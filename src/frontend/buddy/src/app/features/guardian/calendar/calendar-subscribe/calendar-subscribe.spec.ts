import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import {
  CalendarRole,
  CalendarsService,
  CalendarSummary,
  IcalTokenSummary,
} from '../../../../core/calendars.service';
import { CalendarSubscribe } from './calendar-subscribe';

describe('CalendarSubscribe', () => {
  const feedPath = '/calendars/feeds/cal-1/ical/plaintext-secret';

  function calendar(role: CalendarRole): CalendarSummary {
    return { id: 'cal-1', name: 'Family', role } as CalendarSummary;
  }

  function token(overrides: Partial<IcalTokenSummary> = {}): IcalTokenSummary {
    return {
      tokenId: 'token-1',
      issuedAt: '2026-10-01T00:00:00Z',
      kind: 'MineAndUnassigned',
      ...overrides,
    };
  }

  async function setup(role: CalendarRole, service: Partial<CalendarsService> = {}) {
    const stub: Partial<CalendarsService> = {
      listIcalTokens: vi.fn(async () => []),
      createIcalToken: vi.fn(async () => ({
        tokenId: 'token-new',
        token: 'plaintext-secret',
        subscriptionPath: feedPath,
        issuedAt: '2026-11-10T00:00:00Z',
        kind: 'MineAndUnassigned',
      })),
      revokeIcalToken: vi.fn(async () => undefined),
      icalFeedUrl: vi.fn((path: string) => `https://api.buddy.test${path}`),
      ...service,
    } as Partial<CalendarsService>;

    await TestBed.configureTestingModule({
      imports: [CalendarSubscribe],
      providers: [{ provide: CalendarsService, useValue: stub }],
    }).compileComponents();

    const fixture = TestBed.createComponent(CalendarSubscribe);
    fixture.componentRef.setInput('calendar', calendar(role));
    fixture.detectChanges();
    return { fixture, service: stub, el: fixture.nativeElement as HTMLElement };
  }

  async function settle(fixture: { detectChanges: () => void }) {
    for (let round = 0; round < 2; round++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    fixture.detectChanges();
  }

  function button(el: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === text);
  }

  async function openPanel(fixture: { detectChanges: () => void }, el: HTMLElement) {
    button(el, 'Subscribe to Family')!.click();
    await settle(fixture);
  }

  it('is closed by default and loads nothing until opened', async () => {
    const { el, service } = await setup('Owner');

    expect(el.textContent).not.toContain('Generate new link');
    expect(service.listIcalTokens).not.toHaveBeenCalled();
  });

  it('lets an owner pick the kind, with Everything preselected', async () => {
    const { fixture, el, service } = await setup('Owner');
    await openPanel(fixture, el);

    const radios = Array.from(el.querySelectorAll('[role="radio"]'));
    expect(radios.map((r) => r.textContent?.trim())).toEqual(['Everything', 'Mine + unassigned']);
    expect(radios[0].getAttribute('aria-checked')).toBe('true');

    button(el, 'Generate new link')!.click();
    await settle(fixture);
    expect(service.createIcalToken).toHaveBeenCalledWith('cal-1', 'Everything');

    (radios[1] as HTMLElement).click();
    fixture.detectChanges();
    button(el, 'Generate new link')!.click();
    await settle(fixture);
    expect(service.createIcalToken).toHaveBeenLastCalledWith('cal-1', 'MineAndUnassigned');
  });

  it.each<CalendarRole>(['Contributor', 'Viewer'])(
    'shows %s no picker and creates a MineAndUnassigned link',
    async (role) => {
      const { fixture, el, service } = await setup(role);
      await openPanel(fixture, el);

      expect(el.querySelector('[role="radiogroup"]')).toBeNull();
      expect(el.textContent).toContain('tasks assigned to you and tasks nobody is assigned to');

      button(el, 'Generate new link')!.click();
      await settle(fixture);

      expect(service.createIcalToken).toHaveBeenCalledWith('cal-1', 'MineAndUnassigned');
      expect(el.textContent).toContain(`https://api.buddy.test${feedPath}`);
      expect(el.textContent).toContain('Copy this link now');
    },
  );

  it('lists the tokens the service returns with their kind and reloads after a revoke', async () => {
    const listIcalTokens = vi
      .fn()
      .mockResolvedValueOnce([token({ tokenId: 'a' }), token({ tokenId: 'b', kind: 'Everything' })])
      .mockResolvedValue([token({ tokenId: 'b', kind: 'Everything' })]);
    const { fixture, el, service } = await setup('Owner', { listIcalTokens });
    await openPanel(fixture, el);

    expect(listIcalTokens).toHaveBeenCalledWith('cal-1');
    expect(el.textContent).toContain('Mine + unassigned');
    expect(el.querySelectorAll('li')).toHaveLength(2);

    button(el, 'Revoke')!.click();
    await settle(fixture);

    expect(service.revokeIcalToken).toHaveBeenCalledWith('cal-1', 'a');
    expect(el.querySelectorAll('li')).toHaveLength(1);
  });

  it('shows the empty state, also after a role loss empties the list', async () => {
    const { fixture, el } = await setup('Viewer');
    await openPanel(fixture, el);

    expect(el.textContent).toContain('You have no subscription links of your own');
  });

  it('shows an error when loading the links fails', async () => {
    const { fixture, el } = await setup('Owner', {
      listIcalTokens: vi.fn(async () => Promise.reject(new Error('boom'))),
    });
    await openPanel(fixture, el);

    expect(el.textContent).toContain('Unable to load subscription links.');
  });

  it.each([403, 404])('shows a friendly message when create fails with %s', async (status) => {
    const { fixture, el } = await setup('Contributor', {
      createIcalToken: vi.fn(async () =>
        Promise.reject(new HttpErrorResponse({ status, error: 'raw backend text' })),
      ),
    });
    await openPanel(fixture, el);

    button(el, 'Generate new link')!.click();
    await settle(fixture);

    expect(el.textContent).toContain('Unable to generate a subscription link.');
    expect(el.textContent).not.toContain('raw backend text');
    expect(el.textContent).not.toContain('Copy this link now');
  });

  it('shows a friendly message and reloads the list when revoke fails with 404', async () => {
    const listIcalTokens = vi.fn().mockResolvedValueOnce([token()]).mockResolvedValue([]);
    const { fixture, el } = await setup('Contributor', {
      listIcalTokens,
      revokeIcalToken: vi.fn(async () =>
        Promise.reject(new HttpErrorResponse({ status: 404, error: 'raw' })),
      ),
    });
    await openPanel(fixture, el);

    button(el, 'Revoke')!.click();
    await settle(fixture);

    expect(el.textContent).toContain('Unable to revoke this link.');
    expect(el.textContent).not.toContain('raw');
    expect(listIcalTokens).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('You have no subscription links of your own');
  });

  it('copies the URL and drops it when the panel closes', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture, el } = await setup('Contributor');
    await openPanel(fixture, el);
    button(el, 'Generate new link')!.click();
    await settle(fixture);

    button(el, 'Copy')!.click();
    await settle(fixture);
    expect(writeText).toHaveBeenCalledWith(`https://api.buddy.test${feedPath}`);
    expect(button(el, 'Copied')).toBeDefined();

    button(el, 'Close Family')!.click();
    await settle(fixture);
    expect(el.textContent).not.toContain(feedPath);
  });
});
