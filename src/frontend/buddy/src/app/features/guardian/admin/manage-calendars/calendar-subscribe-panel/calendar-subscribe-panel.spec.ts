import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CalendarRole,
  CalendarsService,
  IcalTokenSummary,
} from '../../../../../core/calendars.service';
import { CALENDAR_ROLES, calendarSummary } from '../calendar-test-fixtures';
import { CalendarSubscribePanel } from './calendar-subscribe-panel';

describe('CalendarSubscribePanel', () => {
  const feedPath = '/calendars/feeds/cal-1/ical/plaintext-secret';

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
      imports: [CalendarSubscribePanel],
      providers: [{ provide: CalendarsService, useValue: stub }],
    }).compileComponents();

    const fixture = TestBed.createComponent(CalendarSubscribePanel);
    fixture.componentRef.setInput('calendar', calendarSummary(role));
    fixture.detectChanges();
    await settle(fixture);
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

  async function generate(fixture: { detectChanges: () => void }, el: HTMLElement) {
    button(el, 'Generate new link')!.click();
    await settle(fixture);
  }

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('loads the tokens of the calendar on creation, with no toggle button of its own', async () => {
    const { el, service } = await setup('Owner');

    expect(service.listIcalTokens).toHaveBeenCalledWith('cal-1');
    expect(el.querySelector('[aria-expanded]')).toBeNull();
    expect(button(el, 'Generate new link')).toBeDefined();
  });

  it('lets an owner pick the kind, with Everything preselected', async () => {
    const { fixture, el, service } = await setup('Owner');

    const radios = Array.from(el.querySelectorAll('[role="radio"]'));
    expect(radios.map((r) => r.textContent?.trim())).toEqual(['Everything', 'Mine + unassigned']);
    expect(radios[0].getAttribute('aria-checked')).toBe('true');

    await generate(fixture, el);
    expect(service.createIcalToken).toHaveBeenCalledWith('cal-1', 'Everything');

    (radios[1] as HTMLElement).click();
    fixture.detectChanges();
    await generate(fixture, el);
    expect(service.createIcalToken).toHaveBeenLastCalledWith('cal-1', 'MineAndUnassigned');
  });

  it.each<CalendarRole>(['Contributor', 'Viewer'])(
    'shows %s no picker and creates a MineAndUnassigned link',
    async (role) => {
      const { fixture, el, service } = await setup(role);

      expect(el.querySelector('app-segmented-control')).toBeNull();
      expect(el.querySelector('[role="radiogroup"]')).toBeNull();
      expect(el.textContent).toContain('tasks assigned to you and tasks nobody is assigned to');

      await generate(fixture, el);

      expect(service.createIcalToken).toHaveBeenCalledOnce();
      expect(service.createIcalToken).toHaveBeenCalledWith('cal-1', 'MineAndUnassigned');
      expect(el.textContent).toContain(`https://api.buddy.test${feedPath}`);
      expect(el.textContent).toContain('Copy this link now');
    },
  );

  it.each<CalendarRole>(CALENDAR_ROLES)(
    'lists exactly the tokens the service returns for %s, of both kinds',
    async (role) => {
      const { el } = await setup(role, {
        listIcalTokens: vi.fn(async () => [
          token({ tokenId: 'a' }),
          token({ tokenId: 'b', kind: 'Everything' }),
        ]),
      });

      expect(el.querySelectorAll('li')).toHaveLength(2);
      expect(el.textContent).toContain('Mine + unassigned');
      expect(el.textContent).toContain('Everything');
    },
  );

  it('reloads the list after a revoke', async () => {
    const listIcalTokens = vi
      .fn()
      .mockResolvedValueOnce([token({ tokenId: 'a' }), token({ tokenId: 'b', kind: 'Everything' })])
      .mockResolvedValue([token({ tokenId: 'b', kind: 'Everything' })]);
    const { fixture, el, service } = await setup('Owner', { listIcalTokens });

    button(el, 'Revoke')!.click();
    await settle(fixture);

    expect(service.revokeIcalToken).toHaveBeenCalledWith('cal-1', 'a');
    expect(el.querySelectorAll('li')).toHaveLength(1);
  });

  it('shows the empty state', async () => {
    const { el } = await setup('Viewer');

    expect(el.textContent).toContain('You have no subscription links of your own');
  });

  it('shows an error when loading the links fails', async () => {
    const { el } = await setup('Owner', {
      listIcalTokens: vi.fn(async () => Promise.reject(new Error('boom'))),
    });

    expect(el.textContent).toContain('Unable to load subscription links.');
  });

  it.each([403, 404, 500])('shows a friendly message when create fails with %s', async (status) => {
    const { fixture, el } = await setup('Contributor', {
      createIcalToken: vi.fn(async () =>
        Promise.reject(new HttpErrorResponse({ status, error: 'raw backend text' })),
      ),
    });

    await generate(fixture, el);

    expect(el.textContent).toContain('Unable to generate a subscription link.');
    expect(el.textContent).not.toContain('raw backend text');
    expect(el.textContent).not.toContain('Copy this link now');
    expect(el.textContent).not.toContain(feedPath);
  });

  it('allows exactly one create call on a double click of Generate', async () => {
    let release!: () => void;
    const createIcalToken = vi.fn(
      () =>
        new Promise<never>((resolve) => {
          release = () =>
            resolve({
              tokenId: 'token-new',
              token: 'plaintext-secret',
              subscriptionPath: feedPath,
              issuedAt: '2026-11-10T00:00:00Z',
              kind: 'MineAndUnassigned',
            } as never);
        }),
    );
    const { fixture, el } = await setup('Contributor', { createIcalToken });

    const generateButton = button(el, 'Generate new link')!;
    generateButton.click();
    fixture.detectChanges();
    expect(generateButton.disabled).toBe(true);
    generateButton.click();

    expect(createIcalToken).toHaveBeenCalledTimes(1);
    release();
    await settle(fixture);
    expect(createIcalToken).toHaveBeenCalledTimes(1);
  });

  it('shows a friendly message and reloads the list when revoke fails with 404', async () => {
    const listIcalTokens = vi.fn().mockResolvedValueOnce([token()]).mockResolvedValue([]);
    const { fixture, el } = await setup('Contributor', {
      listIcalTokens,
      revokeIcalToken: vi.fn(async () =>
        Promise.reject(new HttpErrorResponse({ status: 404, error: 'raw' })),
      ),
    });

    button(el, 'Revoke')!.click();
    await settle(fixture);

    expect(el.textContent).toContain('Unable to revoke this link.');
    expect(el.textContent).not.toContain('raw');
    expect(listIcalTokens).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('You have no subscription links of your own');
  });

  it('copies the URL, shows Copied, and drops the plaintext URL when destroyed', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture, el } = await setup('Contributor');
    await generate(fixture, el);

    button(el, 'Copy')!.click();
    await settle(fixture);
    expect(writeText).toHaveBeenCalledWith(`https://api.buddy.test${feedPath}`);
    expect(button(el, 'Copied')).toBeDefined();

    // Closing the panel destroys it; reopening builds a new one that never saw the plaintext URL.
    fixture.destroy();
    const reopened = TestBed.createComponent(CalendarSubscribePanel);
    reopened.componentRef.setInput('calendar', calendarSummary('Contributor'));
    await settle(reopened);
    expect((reopened.nativeElement as HTMLElement).textContent).not.toContain(feedPath);
  });

  it('keeps showing Copy when the clipboard write is rejected', async () => {
    const writeText = vi.fn(async () => Promise.reject(new Error('denied')));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture, el } = await setup('Owner');
    await generate(fixture, el);

    button(el, 'Copy')!.click();
    await settle(fixture);

    expect(button(el, 'Copy')).toBeDefined();
    expect(button(el, 'Copied')).toBeUndefined();
  });
});
