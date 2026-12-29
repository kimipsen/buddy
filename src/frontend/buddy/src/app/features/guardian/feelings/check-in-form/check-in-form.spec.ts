import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { FEELING_WORDS, MAX_TAGS } from '../../../../core/feelings';
import { FeelingCheckIn, FeelingsService } from '../../../../core/feelings.service';
import { ChildResult } from '../../../../shared/child-result';
import { LateFailures } from '../../../../shared/late-failures/late-failures';
import { FeelingsCheckInForm } from './check-in-form';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 2; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

function button(el: HTMLElement, text: string): HTMLButtonElement {
  return Array.from(el.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === text,
  ) as HTMLButtonElement;
}

function savedShown(el: HTMLElement): boolean {
  return el.querySelector('[role="status"]') !== null;
}

function pressed(el: HTMLElement, label: string): boolean {
  return button(el, label).getAttribute('aria-pressed') === 'true';
}

async function pickZone(
  fixture: ComponentFixture<unknown>,
  el: HTMLElement,
  zone: string,
): Promise<void> {
  (el.querySelector(`button[data-zone="${zone}"]`) as HTMLButtonElement).click();
  await settle(fixture);
}

// Logs a Blue observation and leaves the "Saved." notice showing.
async function saveOne(fixture: ComponentFixture<unknown>, el: HTMLElement): Promise<void> {
  await pickZone(fixture, el, 'Blue');
  button(el, 'Save').click();
  await settle(fixture);
}

async function setNote(
  fixture: ComponentFixture<unknown>,
  el: HTMLElement,
  text: string,
): Promise<void> {
  const textarea = el.querySelector('textarea') as HTMLTextAreaElement;
  textarea.value = text;
  textarea.dispatchEvent(new Event('input'));
  await settle(fixture);
}

const observation: FeelingCheckIn = {
  id: 'c1',
  zone: 'Red',
  tags: ['Angry'],
  note: 'At pickup',
  date: '2026-10-12',
  time: '15:10',
  loggedBy: 'guardian-1',
  isSelfReport: false,
  recordedAt: '2026-10-12T13:10:00Z',
};

describe('FeelingsCheckInForm', () => {
  async function setup(
    editing: FeelingCheckIn | null = null,
    { render = true }: { render?: boolean } = {},
  ) {
    const feelings = {
      logCheckIn: vi.fn(async () => observation),
      editCheckIn: vi.fn(async () => observation),
    } satisfies Partial<FeelingsService>;

    await TestBed.configureTestingModule({
      imports: [FeelingsCheckInForm],
      providers: [{ provide: FeelingsService, useValue: feelings }, LateFailures],
    }).compileComponents();

    const fixture = TestBed.createComponent(FeelingsCheckInForm);
    fixture.componentRef.setInput('childId', 'child-1');
    fixture.componentRef.setInput('defaultDate', '2026-10-12');
    fixture.componentRef.setInput('editing', editing);
    if (render) {
      await settle(fixture);
    }
    return { fixture, feelings, el: fixture.nativeElement as HTMLElement };
  }

  it('logs an observation now: a zone is all it needs', async () => {
    const { fixture, feelings, el } = await setup();

    expect(button(el, 'Save').disabled).toBe(true);
    (el.querySelector('button[data-zone="Blue"]') as HTMLButtonElement).click();
    await settle(fixture);
    button(el, 'Tired').click();
    await settle(fixture);
    button(el, 'Save').click();
    await settle(fixture);

    expect(feelings.logCheckIn).toHaveBeenCalledWith(
      'child-1',
      { zone: 'Blue', tags: ['Tired'], note: '' },
      null,
      null,
    );
    expect(el.textContent).toContain('Saved.');
  });

  it('logs an earlier moment, defaulting to the selected day, and drops words of another zone', async () => {
    const { fixture, feelings, el } = await setup();

    (el.querySelector('button[data-zone="Yellow"]') as HTMLButtonElement).click();
    await settle(fixture);
    button(el, 'Worried').click();
    button(el, 'School').click();
    await settle(fixture);
    (el.querySelector('button[data-zone="Red"]') as HTMLButtonElement).click();
    await settle(fixture);
    button(el, 'Earlier').click();
    await settle(fixture);

    // Earlier needs a time too.
    expect(button(el, 'Save').disabled).toBe(true);
    fixture.componentInstance['time'].set('15:10');
    await settle(fixture);
    button(el, 'Save').click();
    await settle(fixture);

    expect(feelings.logCheckIn).toHaveBeenCalledWith(
      'child-1',
      { zone: 'Red', tags: ['School'], note: '' },
      '2026-10-12',
      '15:10',
    );
  });

  it('edits an observation in full and emits it', async () => {
    const { fixture, feelings, el } = await setup(observation);
    const saved: ChildResult<FeelingCheckIn>[] = [];
    fixture.componentInstance.saved.subscribe((c) => saved.push(c));

    expect(el.textContent).toContain('Edit the observation');
    expect(el.querySelector('button[data-zone="Red"]')?.getAttribute('aria-pressed')).toBe('true');

    (el.querySelector('button[data-zone="Yellow"]') as HTMLButtonElement).click();
    await settle(fixture);
    button(el, 'Save').click();
    await settle(fixture);

    expect(feelings.editCheckIn).toHaveBeenCalledWith('child-1', 'c1', {
      zone: 'Yellow',
      tags: [],
      note: 'At pickup',
      date: '2026-10-12',
      time: '15:10',
    });
    expect(saved).toEqual([{ childId: 'child-1', value: observation }]);
  });

  describe('a save that finishes after the child changed', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    async function switchTo(fixture: ComponentFixture<unknown>, id: string) {
      fixture.componentRef.setInput('childId', id);
      await settle(fixture);
    }

    it('keeps the new child’s form, Save disabled and no notice, until its own save finishes', async () => {
      const { fixture, feelings, el } = await setup();
      const first = deferred<FeelingCheckIn>();
      const second = deferred<FeelingCheckIn>();
      feelings.logCheckIn.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

      await pickZone(fixture, el, 'Blue');
      button(el, 'Save').click();
      await settle(fixture);
      await switchTo(fixture, 'child-2');
      await pickZone(fixture, el, 'Red');
      button(el, 'Save').click();
      await settle(fixture);

      first.resolve(observation);
      await settle(fixture);

      expect(el.querySelector('button[data-zone="Red"]')?.getAttribute('aria-pressed')).toBe(
        'true',
      );
      expect(button(el, 'Save').disabled).toBe(true);
      expect(savedShown(el)).toBe(false);

      second.resolve(observation);
      await settle(fixture);

      expect(feelings.logCheckIn).toHaveBeenLastCalledWith(
        'child-2',
        { zone: 'Red', tags: [], note: '' },
        null,
        null,
      );
      expect(savedShown(el)).toBe(true);
      expect(el.querySelector('button[data-zone][aria-pressed="true"]')).toBeNull();
    });

    it('still tells the page which child the late save was for', async () => {
      const { fixture, feelings, el } = await setup();
      const first = deferred<FeelingCheckIn>();
      feelings.logCheckIn.mockReturnValueOnce(first.promise);
      const saved: ChildResult<FeelingCheckIn>[] = [];
      fixture.componentInstance.saved.subscribe((c) => saved.push(c));

      await pickZone(fixture, el, 'Blue');
      button(el, 'Save').click();
      await settle(fixture);
      await switchTo(fixture, 'child-2');
      first.resolve(observation);
      await settle(fixture);

      expect(saved).toEqual([{ childId: 'child-1', value: observation }]);
      expect(savedShown(el)).toBe(false);
    });

    it('shows no error for the new child when the first save fails', async () => {
      const { fixture, feelings, el } = await setup();
      const first = deferred<FeelingCheckIn>();
      feelings.logCheckIn.mockReturnValueOnce(first.promise);

      await pickZone(fixture, el, 'Blue');
      button(el, 'Save').click();
      await settle(fixture);
      await switchTo(fixture, 'child-2');
      first.reject(new Error('500'));
      await settle(fixture);

      expect(el.textContent).not.toContain('Unable to save the check-in.');
    });

    it('still shows the error when the save for the shown child fails', async () => {
      const { fixture, feelings, el } = await setup();
      feelings.logCheckIn.mockRejectedValueOnce(new Error('500'));

      await pickZone(fixture, el, 'Blue');
      button(el, 'Save').click();
      await settle(fixture);

      expect(el.textContent).toContain('Unable to save the check-in.');
    });

    it('uses the child, moment and date the save was started with', async () => {
      const { fixture, feelings, el } = await setup();
      const first = deferred<FeelingCheckIn>();
      feelings.logCheckIn.mockReturnValueOnce(first.promise);

      await pickZone(fixture, el, 'Blue');
      button(el, 'Earlier').click();
      await settle(fixture);
      fixture.componentInstance['time'].set('15:10');
      await settle(fixture);
      button(el, 'Save').click();
      await switchTo(fixture, 'child-2');

      expect(feelings.logCheckIn).toHaveBeenCalledWith(
        'child-1',
        { zone: 'Blue', tags: [], note: '' },
        '2026-10-12',
        '15:10',
      );
    });

    // Accepted: A, then B, then A again while the save runs. The form is for child 1 again when the
    // result arrives, so it is applied, and what was half-typed for child 1 since is reset.
    it('applies the result when the form is back on the same child', async () => {
      const { fixture, feelings, el } = await setup();
      const first = deferred<FeelingCheckIn>();
      feelings.logCheckIn.mockReturnValueOnce(first.promise);

      await pickZone(fixture, el, 'Blue');
      button(el, 'Save').click();
      await settle(fixture);
      await switchTo(fixture, 'child-2');
      await switchTo(fixture, 'child-1');
      await pickZone(fixture, el, 'Red');
      first.resolve(observation);
      await settle(fixture);

      expect(savedShown(el)).toBe(true);
      expect(el.querySelector('button[data-zone][aria-pressed="true"]')).toBeNull();
    });
  });

  describe('a failure the form no longer shows (late failures)', () => {
    const lateKey = 'feelings.guardian.form.lateSaveError';

    async function setupPending() {
      const ctx = await setup();
      const pending: { reject: (reason: unknown) => void; resolve: (v: FeelingCheckIn) => void }[] =
        [];
      ctx.feelings.logCheckIn.mockImplementation(
        () =>
          new Promise<FeelingCheckIn>((resolve, reject) => {
            pending.push({ resolve, reject });
          }),
      );
      const lateFailures = TestBed.inject(LateFailures);

      async function save() {
        await pickZone(ctx.fixture, ctx.el, 'Blue');
        button(ctx.el, 'Save').click();
        await settle(ctx.fixture);
      }
      async function switchTo(id: string) {
        ctx.fixture.componentRef.setInput('childId', id);
        await settle(ctx.fixture);
      }

      return { ...ctx, pending, lateFailures, save, switchTo };
    }

    it('reports a save that fails after a switch, and shows nothing in the new child’s form', async () => {
      const { fixture, el, pending, lateFailures, save, switchTo } = await setupPending();

      await save();
      await switchTo('child-2');
      pending[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([{ childId: 'child-1', messageKey: lateKey }]);
      expect(el.textContent).not.toContain('Unable to save the check-in.');
      expect(button(el, 'Save').disabled).toBe(true);
    });

    it('reports a late failure of an edit', async () => {
      const { fixture, feelings, lateFailures, switchTo } = await setupPending();
      feelings.editCheckIn.mockRejectedValueOnce(new Error('500'));
      fixture.componentRef.setInput('editing', observation);
      await settle(fixture);
      let reject!: (reason: unknown) => void;
      feelings.editCheckIn.mockReset();
      feelings.editCheckIn.mockImplementation(
        () => new Promise<FeelingCheckIn>((_res, rej) => (reject = rej)),
      );

      button(fixture.nativeElement, 'Save').click();
      await settle(fixture);
      fixture.componentRef.setInput('editing', null);
      await switchTo('child-2');
      reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([{ childId: 'child-1', messageKey: lateKey }]);
    });

    it('reports nothing when the child is still selected, and shows the in-form error', async () => {
      const { fixture, el, pending, lateFailures, save } = await setupPending();

      await save();
      pending[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
      expect(el.textContent).toContain('Unable to save the check-in.');
    });

    it('reports nothing for a success after a switch', async () => {
      const { fixture, pending, lateFailures, save, switchTo } = await setupPending();

      await save();
      await switchTo('child-2');
      pending[0].resolve(observation);
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
    });

    it('leaves the typed content cleared after a late failure (no restore)', async () => {
      const { fixture, el, pending, save, switchTo } = await setupPending();

      await save();
      await switchTo('child-2');
      pending[0].reject(new Error('500'));
      await settle(fixture);
      await switchTo('child-1');

      expect(el.querySelector('button[data-zone][aria-pressed="true"]')).toBeNull();
    });

    it('throws without a LateFailures provider', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [FeelingsCheckInForm],
        providers: [{ provide: FeelingsService, useValue: {} }],
      }).compileComponents();

      expect(() => TestBed.createComponent(FeelingsCheckInForm)).toThrow();
    });
  });

  describe('the save error per child', () => {
    const saveError = 'Unable to save the check-in.';

    // One deferred logCheckIn per child, so a test fails each child's request on its own.
    async function setupPerChild() {
      const pending = new Map<string, { reject: (reason: unknown) => void }>();
      const ctx = await setup();
      // The child is read when the request starts, as the form passes its own childId.
      ctx.feelings.logCheckIn.mockImplementation(
        () =>
          new Promise<FeelingCheckIn>((_resolve, reject) => {
            pending.set(ctx.fixture.componentInstance.childId(), { reject });
          }),
      );

      async function switchTo(childId: string) {
        ctx.fixture.componentRef.setInput('childId', childId);
        await settle(ctx.fixture);
      }

      async function save() {
        await pickZone(ctx.fixture, ctx.el, 'Blue');
        button(ctx.el, 'Save').click();
        await settle(ctx.fixture);
      }

      async function fail(childId: string) {
        pending.get(childId)!.reject(new Error('500'));
        await settle(ctx.fixture);
      }

      return { ...ctx, switchTo, save, fail };
    }

    it('case 1: shows no error for the new child when the failure came before the switch', async () => {
      const { feelings, el, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('child-1');
      expect(feelings.logCheckIn).toHaveBeenCalledWith('child-1', expect.anything(), null, null);
      expect(el.textContent).toContain(saveError);

      await switchTo('child-2');

      expect(el.textContent).not.toContain(saveError);
    });

    it('case 2: shows no error for the new child when the first child’s save fails after the switch', async () => {
      const { feelings, el, switchTo, save, fail } = await setupPerChild();

      await save();
      expect(feelings.logCheckIn).toHaveBeenCalledWith('child-1', expect.anything(), null, null);
      expect(button(el, 'Save').disabled).toBe(true);

      await switchTo('child-2');
      await fail('child-1');

      expect(el.textContent).not.toContain(saveError);
    });

    it('case 3: keeps the first child’s error off the second child’s form, shows the second’s own, and none under the first on return', async () => {
      const { feelings, el, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('child-1');
      expect(el.textContent).toContain(saveError);

      await switchTo('child-2');
      expect(el.textContent).not.toContain(saveError);

      await save();
      expect(feelings.logCheckIn).toHaveBeenCalledWith('child-2', expect.anything(), null, null);
      expect(el.textContent).not.toContain(saveError);
      await fail('child-2');
      expect(el.textContent).toContain(saveError);

      // The form starts empty per child by design, so child 1's error is gone too.
      await switchTo('child-1');
      expect(el.textContent).not.toContain(saveError);
    });
  });

  it('shows the save error', async () => {
    const { fixture, feelings, el } = await setup();
    feelings.logCheckIn.mockRejectedValueOnce(new Error('400'));

    (el.querySelector('button[data-zone="Green"]') as HTMLButtonElement).click();
    await settle(fixture);
    button(el, 'Save').click();
    await settle(fixture);

    expect(el.textContent).toContain('Unable to save the check-in.');
  });

  it('deselects a tag by clicking it again', async () => {
    const { fixture, feelings, el } = await setup();

    await pickZone(fixture, el, 'Yellow');
    button(el, 'Worried').click();
    button(el, 'Frustrated').click();
    await settle(fixture);
    button(el, 'Worried').click();
    await settle(fixture);

    expect(pressed(el, 'Worried')).toBe(false);
    expect(pressed(el, 'Frustrated')).toBe(true);
    button(el, 'Save').click();
    await settle(fixture);
    expect(feelings.logCheckIn).toHaveBeenCalledWith(
      'child-1',
      { zone: 'Yellow', tags: ['Frustrated'], note: '' },
      null,
      null,
    );
  });

  it('never keeps more than the maximum number of tags', async () => {
    const { fixture, feelings, el } = await setup();
    const words = FEELING_WORDS.Yellow;
    const kept = words.slice(0, MAX_TAGS);
    const extra = words[MAX_TAGS];

    await pickZone(fixture, el, 'Yellow');
    for (const word of kept) {
      button(el, word).click();
    }
    await settle(fixture);
    // The chip is disabled once full, so the over-limit toggle goes straight to the handler.
    fixture.componentInstance['toggleTag'](extra);
    await settle(fixture);

    const tags = fixture.componentInstance['tags']();
    expect(tags).toHaveLength(MAX_TAGS);
    expect(tags).not.toContain(extra);
    button(el, 'Save').click();
    await settle(fixture);
    expect(feelings.logCheckIn).toHaveBeenCalledWith(
      'child-1',
      { zone: 'Yellow', tags: [...kept], note: '' },
      null,
      null,
    );
  });

  it('takes the selected day when Earlier is chosen with an empty date', async () => {
    const { fixture, el } = await setup();

    button(el, 'Earlier').click();
    await settle(fixture);

    expect(fixture.componentInstance['date']()).toBe('2026-10-12');
  });

  it('keeps a date that is already set when Earlier is chosen', async () => {
    const { fixture, feelings, el } = await setup();

    await pickZone(fixture, el, 'Blue');
    fixture.componentInstance['date'].set('2026-10-10');
    button(el, 'Earlier').click();
    await settle(fixture);
    fixture.componentInstance['time'].set('09:00');
    await settle(fixture);
    button(el, 'Save').click();
    await settle(fixture);

    expect(feelings.logCheckIn).toHaveBeenCalledWith(
      'child-1',
      { zone: 'Blue', tags: [], note: '' },
      '2026-10-10',
      '09:00',
    );
  });

  it('leaves an empty date alone when Now is chosen', async () => {
    const { fixture, el } = await setup();

    button(el, 'Now').click();
    await settle(fixture);

    expect(fixture.componentInstance['date']()).toBe('');
  });

  it('needs both a date and a time for an earlier moment', async () => {
    const { fixture, el } = await setup();

    await pickZone(fixture, el, 'Blue');
    button(el, 'Earlier').click();
    await settle(fixture);
    fixture.componentInstance['time'].set('15:10');
    fixture.componentInstance['date'].set('');
    await settle(fixture);
    expect(button(el, 'Save').disabled).toBe(true);

    fixture.componentInstance['date'].set('2026-10-12');
    await settle(fixture);
    expect(button(el, 'Save').disabled).toBe(false);

    fixture.componentInstance['time'].set('');
    await settle(fixture);
    expect(button(el, 'Save').disabled).toBe(true);
  });

  it('trims the note before saving', async () => {
    const { fixture, feelings, el } = await setup();

    await pickZone(fixture, el, 'Blue');
    await setNote(fixture, el, '  At pickup  ');
    button(el, 'Save').click();
    await settle(fixture);

    expect(feelings.logCheckIn).toHaveBeenCalledWith(
      'child-1',
      { zone: 'Blue', tags: [], note: 'At pickup' },
      null,
      null,
    );
  });

  it('shows no "Saved." notice on a fresh form', async () => {
    const { el } = await setup();

    expect(savedShown(el)).toBe(false);
  });

  it('clears the "Saved." notice when a zone is picked', async () => {
    const { fixture, el } = await setup();

    await saveOne(fixture, el);
    expect(savedShown(el)).toBe(true);
    await pickZone(fixture, el, 'Yellow');

    expect(savedShown(el)).toBe(false);
  });

  it('clears the "Saved." notice when an edit starts', async () => {
    const { fixture, el } = await setup();

    await saveOne(fixture, el);
    expect(savedShown(el)).toBe(true);
    fixture.componentRef.setInput('editing', observation);
    await settle(fixture);

    expect(savedShown(el)).toBe(false);
    expect(el.querySelector('button[data-zone="Red"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the "Saved." notice when the edit ends', async () => {
    const { fixture, el } = await setup(observation);

    button(el, 'Save').click();
    await settle(fixture);
    expect(savedShown(el)).toBe(true);
    fixture.componentRef.setInput('editing', null);
    await settle(fixture);

    expect(savedShown(el)).toBe(true);
  });

  it('empties the form after a save', async () => {
    const { fixture, el } = await setup();

    await pickZone(fixture, el, 'Blue');
    button(el, 'Tired').click();
    await setNote(fixture, el, 'x');
    button(el, 'Save').click();
    await settle(fixture);

    expect(fixture.componentInstance['zone']()).toBeNull();
    expect(fixture.componentInstance['tags']()).toEqual([]);
    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('');
    expect(el.querySelector('button[data-zone][aria-pressed="true"]')).toBeNull();
  });

  it('pre-selects the tags of the observation being edited', async () => {
    const { el } = await setup(observation);

    expect(pressed(el, 'Angry')).toBe(true);
    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('At pickup');
    expect(button(el, 'Now')).toBeUndefined();
    expect(button(el, 'Earlier')).toBeUndefined();
  });

  it('clears the form and tells the page when an edit is cancelled', async () => {
    const { fixture, el } = await setup(observation);
    let cancelled = 0;
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);

    button(el, 'Cancel').click();
    await settle(fixture);

    expect(cancelled).toBe(1);
    expect(fixture.componentInstance['zone']()).toBeNull();
    expect(fixture.componentInstance['tags']()).toEqual([]);
    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('');
  });

  it('hides the "Saved." notice when an edit is cancelled', async () => {
    const { fixture, el } = await setup(observation);

    button(el, 'Save').click();
    await settle(fixture);
    expect(savedShown(el)).toBe(true);
    button(el, 'Cancel').click();
    await settle(fixture);

    expect(savedShown(el)).toBe(false);
  });

  it('clears a save error when an edit is cancelled', async () => {
    const { fixture, feelings, el } = await setup(observation);
    feelings.editCheckIn.mockRejectedValueOnce(new Error('400'));

    button(el, 'Save').click();
    await settle(fixture);
    expect(el.textContent).toContain('Unable to save the check-in.');
    button(el, 'Cancel').click();
    await settle(fixture);

    expect(el.textContent).not.toContain('Unable to save the check-in.');
  });

  it('offers Now next to Earlier', async () => {
    const { el } = await setup();

    expect(button(el, 'Now')).toBeDefined();
    expect(button(el, 'Earlier')).toBeDefined();
  });

  it('starts with empty fields before the first render', async () => {
    const { fixture } = await setup(null, { render: false });

    expect(fixture.componentInstance['note']()).toBe('');
    expect(fixture.componentInstance['date']()).toBe('');
    expect(fixture.componentInstance['time']()).toBe('');
  });

  describe('when the selected child changes', () => {
    async function dirty(editing: FeelingCheckIn | null = null) {
      const ctx = await setup(editing);
      if (!editing) {
        await pickZone(ctx.fixture, ctx.el, 'Blue');
        button(ctx.el, 'Tired').click();
        await setNote(ctx.fixture, ctx.el, 'draft');
        button(ctx.el, 'Earlier').click();
        await settle(ctx.fixture);
      }
      return ctx;
    }

    async function switchChild(fixture: ComponentFixture<unknown>, id = 'child-2') {
      fixture.componentRef.setInput('childId', id);
      await settle(fixture);
    }

    it('AC1: empties a half-filled form', async () => {
      const { fixture, el } = await dirty();

      await switchChild(fixture);

      const form = fixture.componentInstance as unknown as Record<string, () => unknown>;
      expect(form['zone']()).toBeNull();
      expect(form['tags']()).toEqual([]);
      expect(form['note']()).toBe('');
      expect(form['when']()).toBe('now');
      expect(form['date']()).toBe('');
      expect(form['time']()).toBe('');
      expect(el.querySelector('button[data-zone][aria-pressed="true"]')).toBeNull();
      expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('');
    });

    it('AC2: keeps a fresh form empty', async () => {
      const { fixture, el } = await setup();

      await switchChild(fixture);

      expect(fixture.componentInstance['zone']()).toBeNull();
      expect(savedShown(el)).toBe(false);
    });

    it('AC3: hides the "Saved." notice', async () => {
      const { fixture, el } = await setup();
      await saveOne(fixture, el);
      expect(savedShown(el)).toBe(true);

      await switchChild(fixture);

      expect(savedShown(el)).toBe(false);
    });

    it('AC4: clears a save error', async () => {
      const { fixture, feelings, el } = await setup();
      feelings.logCheckIn.mockRejectedValueOnce(new Error('400'));
      await pickZone(fixture, el, 'Green');
      button(el, 'Save').click();
      await settle(fixture);
      expect(el.textContent).toContain('Unable to save the check-in.');

      await switchChild(fixture);

      expect(el.textContent).not.toContain('Unable to save the check-in.');
    });

    it('AC5: saves the next observation for the new child', async () => {
      const { fixture, feelings, el } = await dirty();

      await switchChild(fixture);
      await pickZone(fixture, el, 'Yellow');
      button(el, 'Save').click();
      await settle(fixture);

      expect(feelings.logCheckIn).toHaveBeenCalledWith(
        'child-2',
        { zone: 'Yellow', tags: [], note: '' },
        null,
        null,
      );
    });

    it('R5: an edit set together with the child stays filled in', async () => {
      const { fixture, el } = await dirty();

      fixture.componentRef.setInput('childId', 'child-2');
      fixture.componentRef.setInput('editing', observation);
      await settle(fixture);

      expect(pressed(el, 'Angry')).toBe(true);
      expect(el.querySelector('button[data-zone="Red"]')?.getAttribute('aria-pressed')).toBe(
        'true',
      );
      expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('At pickup');
    });

    it('R5: the end of an edit set together with the child leaves an empty form', async () => {
      const { fixture, el } = await dirty(observation);

      fixture.componentRef.setInput('childId', 'child-2');
      fixture.componentRef.setInput('editing', null);
      await settle(fixture);

      expect(fixture.componentInstance['zone']()).toBeNull();
      expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('');
    });

    it('R7: an open edit is emptied when only the child changes', async () => {
      const { fixture } = await dirty(observation);

      await switchChild(fixture);

      expect(fixture.componentInstance['zone']()).toBeNull();
      expect(fixture.componentInstance['tags']()).toEqual([]);
      expect(fixture.componentInstance['note']()).toBe('');
    });
  });
});
