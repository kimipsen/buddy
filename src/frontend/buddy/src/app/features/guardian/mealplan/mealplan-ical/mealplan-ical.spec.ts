import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  IssuedMealplanIcalToken,
  MealplanIcalTokenSummary,
  MealplansService,
} from '../../../../core/mealplans.service';
import { MealplanIcal } from './mealplan-ical';

describe('MealplanIcal', () => {
  function token(overrides: Partial<MealplanIcalTokenSummary> = {}): MealplanIcalTokenSummary {
    return { tokenId: 'token-1', issuedAt: '2026-08-01T00:00:00Z', ...overrides };
  }

  function issuedToken(overrides: Partial<IssuedMealplanIcalToken> = {}): IssuedMealplanIcalToken {
    return {
      tokenId: 'token-new',
      token: 'plaintext-secret',
      subscriptionPath: '/mealplans/plan-1/ical/token-new',
      ...overrides,
    };
  }

  async function setup(mealplans: Partial<MealplansService> = {}) {
    const mealplansStub: Partial<MealplansService> = {
      listIcalTokens: vi.fn(async () => []),
      createIcalToken: vi.fn(async () => issuedToken()),
      revokeIcalToken: vi.fn(async () => undefined),
      icalFeedUrl: vi.fn((path: string) => `https://api.buddy.test${path}`),
      ...mealplans,
    };

    await TestBed.configureTestingModule({
      imports: [MealplanIcal],
      providers: [{ provide: MealplansService, useValue: mealplansStub }],
    }).compileComponents();

    const fixture = TestBed.createComponent(MealplanIcal);
    fixture.componentRef.setInput('childId', 'child-1');

    return { fixture, mealplans: mealplansStub };
  }

  // A mutation that reloads the token list (create, revoke) only starts the reload on the next
  // change detection, so flush a second macrotask round to let the reloaded list render.
  async function settle(fixture: { detectChanges: () => void }) {
    for (let round = 0; round < 2; round++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    fixture.detectChanges();
  }

  function findButtonByText(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(compiled.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === text,
    );
  }

  // One token with a failing revoke, so the revoke error replaces the token list.
  function failingRevokeSetup(overrides: Partial<MealplansService> = {}) {
    return setup({
      listIcalTokens: vi.fn(async () => [token()]),
      revokeIcalToken: vi.fn(async () => Promise.reject(new Error('boom'))),
      ...overrides,
    });
  }

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  function stubClipboard(writeText: (text: string) => Promise<void>) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  }

  afterEach(() => {
    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    } else {
      delete (navigator as { clipboard?: unknown }).clipboard;
    }
  });

  it('loads tokens for the given child on init', async () => {
    const { fixture, mealplans } = await setup();
    await settle(fixture);

    expect(mealplans.listIcalTokens).toHaveBeenCalledWith('child-1');
  });

  it('shows the empty state when there are no tokens', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('No subscription links yet.');
  });

  it('shows an error when loading tokens fails', async () => {
    const { fixture } = await setup({
      listIcalTokens: vi.fn(async () => Promise.reject(new Error('boom'))),
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Unable to load subscription links.');
  });

  it('lists existing tokens with a revoke button each', async () => {
    const tokens = [token({ tokenId: 'token-a' }), token({ tokenId: 'token-b' })];
    const { fixture } = await setup({ listIcalTokens: vi.fn(async () => tokens) });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(
      Array.from(compiled.querySelectorAll('button')).filter(
        (button) => button.textContent?.trim() === 'Revoke',
      ),
    ).toHaveLength(2);
  });

  it('creates a new token and shows the plaintext feed URL with a copy button', async () => {
    const { fixture, mealplans } = await setup({
      createIcalToken: vi.fn(async () =>
        issuedToken({ subscriptionPath: '/mealplans/plan-1/ical/token-new' }),
      ),
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Create subscription link')!.click();
    fixture.detectChanges();

    expect(compiled.textContent).toContain('Creating…');
    expect(findButtonByText(compiled, 'Creating…')!.disabled).toBe(true);

    await settle(fixture);

    expect(mealplans.icalFeedUrl).toHaveBeenCalledWith('/mealplans/plan-1/ical/token-new');
    expect(compiled.textContent).toContain(
      'https://api.buddy.test/mealplans/plan-1/ical/token-new',
    );
    expect(findButtonByText(compiled, 'Copy link')).toBeTruthy();
    expect(compiled.querySelector('app-ical-subscribe-links a')!.getAttribute('href')).toBe(
      'webcal://api.buddy.test/mealplans/plan-1/ical/token-new',
    );
    expect(mealplans.listIcalTokens).toHaveBeenCalledTimes(2);
  });

  it('shows an error when creating a token fails', async () => {
    const { fixture } = await setup({
      createIcalToken: vi.fn(async () => Promise.reject(new Error('boom'))),
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Create subscription link')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to create a subscription link.');
  });

  it('copies the newly issued feed URL to the clipboard and shows a confirmation', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Create subscription link')!.click();
    await settle(fixture);
    findButtonByText(compiled, 'Copy link')!.click();
    await settle(fixture);

    expect(writeText).toHaveBeenCalledWith(
      `https://api.buddy.test${issuedToken().subscriptionPath}`,
    );
    expect(findButtonByText(compiled, 'Copied!')).toBeTruthy();
  });

  it('revokes a token and reloads the token list', async () => {
    let loadCount = 0;
    const tokens = [token({ tokenId: 'token-a' })];
    const listIcalTokens = vi.fn(async () => (loadCount++ === 0 ? tokens : []));
    const { fixture, mealplans } = await setup({ listIcalTokens });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Revoke')!.click();
    await settle(fixture);

    expect(mealplans.revokeIcalToken).toHaveBeenCalledWith('child-1', 'token-a');
    expect(listIcalTokens).toHaveBeenCalledTimes(2);
    expect(compiled.textContent).toContain('No subscription links yet.');
  });

  it('shows an error when revoking a token fails', async () => {
    const tokens = [token({ tokenId: 'token-a' })];
    const { fixture } = await setup({
      listIcalTokens: vi.fn(async () => tokens),
      revokeIcalToken: vi.fn(async () => Promise.reject(new Error('boom'))),
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Revoke')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to revoke that subscription link.');
  });

  it('does not carry a revoke error over to another child', async () => {
    const { fixture, mealplans } = await failingRevokeSetup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Revoke')!.click();
    await settle(fixture);
    expect(compiled.textContent).toContain('Unable to revoke that subscription link.');

    fixture.componentRef.setInput('childId', 'child-2');
    await settle(fixture);

    expect(mealplans.listIcalTokens).toHaveBeenCalledWith('child-2');
    expect(findButtonByText(compiled, 'Revoke')).toBeTruthy();
    expect(compiled.textContent).not.toContain('Unable to revoke that subscription link.');
  });

  it('drops the first feed URL when a second create fails', async () => {
    const { fixture } = await setup({
      createIcalToken: vi
        .fn()
        .mockResolvedValueOnce(issuedToken())
        .mockRejectedValueOnce(new Error('boom')),
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const firstUrl = `https://api.buddy.test${issuedToken().subscriptionPath}`;
    findButtonByText(compiled, 'Create subscription link')!.click();
    await settle(fixture);
    expect(compiled.textContent).toContain(firstUrl);

    findButtonByText(compiled, 'Create subscription link')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to create a subscription link.');
    expect(compiled.textContent).not.toContain(firstUrl);
  });

  it('clears an earlier revoke error when a token is created', async () => {
    const { fixture } = await failingRevokeSetup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Revoke')!.click();
    await settle(fixture);
    expect(compiled.textContent).toContain('Unable to revoke that subscription link.');

    findButtonByText(compiled, 'Create subscription link')!.click();
    await settle(fixture);

    expect(findButtonByText(compiled, 'Revoke')).toBeTruthy();
    expect(compiled.textContent).not.toContain('Unable to revoke that subscription link.');
  });

  it('resets the copy label when a copy fails after a successful one', async () => {
    stubClipboard(
      vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied')),
    );
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Create subscription link')!.click();
    await settle(fixture);
    findButtonByText(compiled, 'Copy link')!.click();
    await settle(fixture);
    expect(findButtonByText(compiled, 'Copied!')).toBeTruthy();

    findButtonByText(compiled, 'Copied!')!.click();
    await settle(fixture);

    expect(findButtonByText(compiled, 'Copy link')).toBeTruthy();
    expect(findButtonByText(compiled, 'Copied!')).toBeUndefined();
  });

  it('does not show the copy confirmation when the first copy fails', async () => {
    stubClipboard(vi.fn(async () => Promise.reject(new Error('denied'))));
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Create subscription link')!.click();
    await settle(fixture);
    findButtonByText(compiled, 'Copy link')!.click();
    await settle(fixture);

    expect(findButtonByText(compiled, 'Copied!')).toBeUndefined();
    expect(findButtonByText(compiled, 'Copy link')).toBeTruthy();
  });

  it('shows "Copy link", not "Copied!", for a create that resolves after the child changed', async () => {
    // This shows a URL issued for child-1 under child-2. The spec covers the copy label only and
    // does not endorse that behaviour.
    const pending = deferred<IssuedMealplanIcalToken>();
    const { fixture } = await setup({ createIcalToken: vi.fn(() => pending.promise) });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Create subscription link')!.click();
    fixture.componentRef.setInput('childId', 'child-2');
    await settle(fixture);

    pending.resolve(issuedToken());
    await settle(fixture);

    expect(compiled.textContent).toContain(
      `https://api.buddy.test${issuedToken().subscriptionPath}`,
    );
    expect(findButtonByText(compiled, 'Copy link')).toBeTruthy();
    expect(findButtonByText(compiled, 'Copied!')).toBeUndefined();
  });
});
