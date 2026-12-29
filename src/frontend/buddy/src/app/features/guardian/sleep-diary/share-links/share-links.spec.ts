import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CreatedShareLink, SleepDiaryService } from '../../../../core/sleep-diary.service';
import { LateFailures } from '../../../../shared/late-failures/late-failures';
import { SleepShareLinks } from './share-links';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 2; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

function button(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(compiled.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === text,
  );
}

function stubClipboard(writeText: () => Promise<void>): void {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('SleepShareLinks', () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  async function setup(service: Partial<SleepDiaryService> = {}) {
    const stub: Partial<SleepDiaryService> = {
      listShareLinks: vi.fn(async () => [
        { id: 'link-1', createdAt: '2026-03-01T10:00:00Z', expiresAt: '2026-03-31T10:00:00Z' },
        { id: 'link-2', createdAt: '2026-03-02T10:00:00Z', expiresAt: null },
      ]),
      createShareLink: vi.fn(async () => ({
        id: 'link-3',
        token: 'secret-token',
        createdAt: '2026-03-05T10:00:00Z',
        expiresAt: null,
      })),
      revokeShareLink: vi.fn(async () => undefined),
      ...service,
    };

    await TestBed.configureTestingModule({
      imports: [SleepShareLinks],
      providers: [{ provide: SleepDiaryService, useValue: stub }, LateFailures],
    }).compileComponents();

    const fixture = TestBed.createComponent(SleepShareLinks);
    fixture.componentRef.setInput('childId', 'child-1');
    await settle(fixture);

    return { fixture, compiled: fixture.nativeElement as HTMLElement, stub };
  }

  it('lists the active links with their expiry', async () => {
    const { compiled, stub } = await setup();

    expect(stub.listShareLinks).toHaveBeenCalledWith('child-1');
    const items = Array.from(compiled.querySelectorAll('li')).map((li) => li.textContent);
    expect(items[0]).toContain('expires Mar 31, 2026');
    expect(items[1]).toContain('no expiry');
  });

  it('creates a link that expires after 30 days by default and shows it once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-05T10:00:00Z'));
    const { fixture, compiled, stub } = await setup();

    button(compiled, 'Create link')!.click();
    await settle(fixture);

    expect(stub.createShareLink).toHaveBeenCalledWith('child-1', '2026-04-04T10:00:00.000Z');
    expect(compiled.textContent).toContain(
      `${window.location.origin}/shared/sleep-diary/secret-token`,
    );
    expect(stub.listShareLinks).toHaveBeenCalledTimes(2);
  });

  it('creates a link with no expiry when Never is chosen', async () => {
    const { fixture, compiled, stub } = await setup();

    (compiled.querySelector('[role="radio"]:last-of-type') as HTMLButtonElement).click();
    await settle(fixture);
    button(compiled, 'Create link')!.click();
    await settle(fixture);

    expect(stub.createShareLink).toHaveBeenCalledWith('child-1', null);
  });

  it('copies the new link', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture, compiled } = await setup();

    button(compiled, 'Create link')!.click();
    await settle(fixture);
    button(compiled, 'Copy')!.click();
    await settle(fixture);

    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/shared/sleep-diary/secret-token`,
    );
    expect(button(compiled, 'Copied')).toBeDefined();
  });

  it('revokes a link and reloads the list', async () => {
    const { fixture, compiled, stub } = await setup();

    (compiled.querySelector('li button') as HTMLButtonElement).click();
    await settle(fixture);

    expect(stub.revokeShareLink).toHaveBeenCalledWith('child-1', 'link-1');
    expect(stub.listShareLinks).toHaveBeenCalledTimes(2);
  });

  it('shows errors from creating and loading', async () => {
    const { fixture, compiled } = await setup({
      listShareLinks: vi.fn(async () => Promise.reject(new Error('boom'))),
      createShareLink: vi.fn(async () => Promise.reject(new Error('boom'))),
    });

    expect(compiled.textContent).toContain('Unable to load the share links.');

    button(compiled, 'Create link')!.click();
    await settle(fixture);
    expect(compiled.textContent).toContain('Unable to create a link.');
  });

  it('offers the four expiry choices', async () => {
    const { compiled } = await setup();

    const labels = Array.from(compiled.querySelectorAll('[role="radio"]')).map((r) =>
      r.textContent?.trim(),
    );
    expect(labels).toEqual(['7 days', '30 days', '90 days', 'Never']);
  });

  it('shows a revoke error and clears it when a link is created', async () => {
    const { fixture, compiled } = await setup({
      revokeShareLink: vi.fn(async () => Promise.reject(new Error('boom'))),
    });

    (compiled.querySelector('li button') as HTMLButtonElement).click();
    await settle(fixture);
    expect(compiled.textContent).toContain('Unable to revoke the link.');

    button(compiled, 'Create link')!.click();
    await settle(fixture);
    expect(compiled.textContent).not.toContain('Unable to revoke the link.');
  });

  it('drops a revoke error when the guardian switches child', async () => {
    const { fixture, compiled, stub } = await setup({
      revokeShareLink: vi.fn(async () => Promise.reject(new Error('boom'))),
    });

    (compiled.querySelector('li button') as HTMLButtonElement).click();
    await settle(fixture);
    expect(compiled.textContent).toContain('Unable to revoke the link.');

    fixture.componentRef.setInput('childId', 'child-2');
    await settle(fixture);

    expect(stub.listShareLinks).toHaveBeenCalledWith('child-2');
    expect(compiled.textContent).not.toContain('Unable to revoke the link.');
  });

  it('stops showing the previous link when a later create fails', async () => {
    const { fixture, compiled } = await setup({
      createShareLink: vi
        .fn<SleepDiaryService['createShareLink']>()
        .mockResolvedValueOnce({
          id: 'link-3',
          token: 'first-token',
          createdAt: '2026-03-05T10:00:00Z',
          expiresAt: null,
        })
        .mockRejectedValueOnce(new Error('boom')),
    });

    button(compiled, 'Create link')!.click();
    await settle(fixture);
    expect(compiled.textContent).toContain('/shared/sleep-diary/first-token');

    button(compiled, 'Create link')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to create a link.');
    expect(compiled.textContent).not.toContain('first-token');
  });

  it('never shows a link created for one child under another child', async () => {
    let finish: (value: CreatedShareLink) => void = () => undefined;
    const { fixture, compiled, stub } = await setup({
      createShareLink: vi.fn(() => new Promise<CreatedShareLink>((resolve) => (finish = resolve))),
    });

    button(compiled, 'Create link')!.click();
    fixture.componentRef.setInput('childId', 'child-2');
    await settle(fixture);
    const listCallsBefore = vi.mocked(stub.listShareLinks!).mock.calls.length;
    finish({
      id: 'link-3',
      token: 'secret-token',
      createdAt: '2026-03-05T10:00:00Z',
      expiresAt: null,
    });
    await settle(fixture);

    expect(compiled.textContent).not.toContain('secret-token');
    expect(button(compiled, 'Copy')).toBeUndefined();
    expect(stub.createShareLink).toHaveBeenCalledTimes(1);
    expect(stub.createShareLink).toHaveBeenCalledWith('child-1', expect.any(String));
    expect(vi.mocked(stub.listShareLinks!).mock.calls.length).toBeGreaterThan(listCallsBefore);
  });

  it('shows Copy again when copying to the clipboard fails', async () => {
    const writeText = vi
      .fn<() => Promise<void>>()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('denied'));
    stubClipboard(writeText);
    const { fixture, compiled } = await setup();

    button(compiled, 'Create link')!.click();
    await settle(fixture);
    button(compiled, 'Copy')!.click();
    await settle(fixture);
    expect(button(compiled, 'Copied')).toBeDefined();

    button(compiled, 'Copied')!.click();
    await settle(fixture);

    expect(writeText).toHaveBeenCalledTimes(2);
    expect(button(compiled, 'Copy')).toBeDefined();
    expect(button(compiled, 'Copied')).toBeUndefined();
  });

  describe('the create action per child', () => {
    function deferred<T>() {
      let resolve: (value: T) => void = () => undefined;
      let reject: (reason: unknown) => void = () => undefined;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    // One deferred create per child, so a test finishes each child's request on its own.
    async function setupPerChild() {
      const pending = new Map<string, ReturnType<typeof deferred<CreatedShareLink>>>();
      const createShareLink = vi.fn<SleepDiaryService['createShareLink']>((childId) => {
        const request = deferred<CreatedShareLink>();
        pending.set(childId, request);
        return request.promise;
      });
      const result = await setup({ createShareLink });

      async function switchTo(childId: string) {
        result.fixture.componentRef.setInput('childId', childId);
        await settle(result.fixture);
      }

      async function create() {
        button(result.compiled, 'Create link')!.click();
        await settle(result.fixture);
      }

      async function fail(childId: string) {
        pending.get(childId)!.reject(new Error('boom'));
        await settle(result.fixture);
      }

      return { ...result, switchTo, create, fail, pending };
    }

    const createError = 'Unable to create a link.';

    it('case 1: shows no error for the new child when the failure came before the switch', async () => {
      const { compiled, switchTo, create, fail } = await setupPerChild();

      await create();
      await fail('child-1');
      expect(compiled.textContent).toContain(createError);

      await switchTo('child-2');

      expect(compiled.textContent).not.toContain(createError);
    });

    it('case 2: shows no error for the new child when the first child’s request fails after the switch', async () => {
      const { compiled, switchTo, create, fail } = await setupPerChild();

      await create();
      await switchTo('child-2');
      await fail('child-1');

      expect(compiled.textContent).not.toContain(createError);
    });

    it('case 3: shows the second child’s own failure under it only, and the first child’s again on return', async () => {
      const { compiled, switchTo, create, fail } = await setupPerChild();

      await create();
      await fail('child-1');
      await switchTo('child-2');
      await create();
      await fail('child-2');
      expect(compiled.textContent).toContain(createError);

      await switchTo('child-1');
      expect(compiled.textContent).toContain(createError);

      await switchTo('child-2');
      expect(compiled.textContent).toContain(createError);
    });

    it('case 3: keeps the first child’s error off the second child’s page until the second fails', async () => {
      const { compiled, switchTo, create, fail } = await setupPerChild();

      await create();
      await fail('child-1');
      await switchTo('child-2');
      expect(compiled.textContent).not.toContain(createError);

      await create();
      expect(compiled.textContent).not.toContain(createError);
      await fail('child-2');
      expect(compiled.textContent).toContain(createError);
    });

    it('case 4: keeps the first child’s create button disabled while it is pending, and the second child’s enabled', async () => {
      const { fixture, compiled, switchTo, create, pending } = await setupPerChild();

      await create();
      expect(button(compiled, 'Create link')!.disabled).toBe(true);

      await switchTo('child-2');
      expect(button(compiled, 'Create link')!.disabled).toBe(false);

      await switchTo('child-1');
      expect(button(compiled, 'Create link')!.disabled).toBe(true);

      pending.get('child-1')!.resolve({
        id: 'link-3',
        token: 'secret-token',
        createdAt: '2026-03-05T10:00:00Z',
        expiresAt: null,
      });
      await settle(fixture);

      expect(button(compiled, 'Create link')!.disabled).toBe(false);
    });
  });

  describe('late failures', () => {
    function deferred<T>() {
      let resolve: (value: T) => void = () => undefined;
      let reject: (reason: unknown) => void = () => undefined;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    async function setupLate() {
      const revokes: ReturnType<typeof deferred<void>>[] = [];
      const creates: ReturnType<typeof deferred<CreatedShareLink>>[] = [];
      const revokeShareLink = vi.fn<SleepDiaryService['revokeShareLink']>(() => {
        const d = deferred<void>();
        revokes.push(d);
        return d.promise;
      });
      const createShareLink = vi.fn<SleepDiaryService['createShareLink']>(() => {
        const d = deferred<CreatedShareLink>();
        creates.push(d);
        return d.promise;
      });
      const ctx = await setup({ revokeShareLink, createShareLink });
      const lateFailures = TestBed.inject(LateFailures);

      async function switchTo(id: string) {
        ctx.fixture.componentRef.setInput('childId', id);
        await settle(ctx.fixture);
      }
      async function revoke() {
        button(ctx.compiled, 'Revoke')!.click();
        await settle(ctx.fixture);
      }
      async function create() {
        button(ctx.compiled, 'Create link')!.click();
        await settle(ctx.fixture);
      }

      return { ...ctx, revokes, creates, lateFailures, switchTo, revoke, create };
    }

    it('reports a revoke that fails after a switch, for the click-time child', async () => {
      const { fixture, stub, revokes, lateFailures, switchTo, revoke } = await setupLate();

      await revoke();
      await switchTo('child-2');
      revokes[0].reject(new Error('500'));
      await settle(fixture);

      expect(stub.revokeShareLink).toHaveBeenCalledWith('child-1', 'link-1');
      expect(lateFailures.entries()).toEqual([
        { childId: 'child-1', messageKey: 'sleepDiary.share.lateRevokeError' },
      ]);
    });

    it('reports a revoke that fails after A -> B -> A (an instance check, not a childId one)', async () => {
      const { fixture, revokes, lateFailures, switchTo, revoke } = await setupLate();

      await revoke();
      await switchTo('child-2');
      await switchTo('child-1');
      revokes[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([
        { childId: 'child-1', messageKey: 'sleepDiary.share.lateRevokeError' },
      ]);
    });

    it('drops the reported revoke failure when the guardian tries again', async () => {
      const { fixture, revokes, lateFailures, switchTo, revoke } = await setupLate();
      await revoke();
      await switchTo('child-2');
      await switchTo('child-1');
      revokes[0].reject(new Error('500'));
      await settle(fixture);
      lateFailures.report('child-2', 'sleepDiary.share.lateRevokeError');
      expect(lateFailures.entries()).toHaveLength(2);

      await revoke();
      revokes[1].resolve();
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([
        { childId: 'child-2', messageKey: 'sleepDiary.share.lateRevokeError' },
      ]);
    });

    it('reports nothing when the child stays selected, and shows the in-form revoke error', async () => {
      const { fixture, compiled, revokes, lateFailures, revoke } = await setupLate();

      await revoke();
      revokes[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
      expect(compiled.textContent).toContain('Unable to revoke the link.');
    });

    it('reports nothing for a revoke that succeeds after a switch', async () => {
      const { fixture, revokes, lateFailures, switchTo, revoke } = await setupLate();

      await revoke();
      await switchTo('child-2');
      revokes[0].resolve();
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
    });

    it('reports a create that fails after a switch', async () => {
      const { fixture, creates, lateFailures, switchTo, create } = await setupLate();

      await create();
      await switchTo('child-2');
      creates[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([
        { childId: 'child-1', messageKey: 'sleepDiary.share.lateCreateError' },
      ]);
    });

    it('reports nothing for a create that fails while the child is still selected', async () => {
      const { fixture, compiled, creates, lateFailures, create } = await setupLate();

      await create();
      creates[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
      expect(compiled.textContent).toContain('Unable to create a link.');
    });

    it('throws without a LateFailures provider', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SleepShareLinks],
        providers: [{ provide: SleepDiaryService, useValue: {} }],
      }).compileComponents();

      expect(() => TestBed.createComponent(SleepShareLinks)).toThrow();
    });
  });
});
