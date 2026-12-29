import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { MedicineEffectNote, MedicinesService } from '../../../../../core/medicines.service';
import { LateFailures } from '../../../../../shared/late-failures/late-failures';
import { EffectNoteForm } from './effect-note-form';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 2; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

function savedNote(overrides: Partial<MedicineEffectNote> = {}): MedicineEffectNote {
  return {
    date: '2026-03-02',
    effects: [{ area: 'Focus', level: 'Good' }],
    sideEffects: [{ kind: 'ReducedAppetite', severity: 'Moderate' }],
    woreOffAt: '15:30',
    note: 'Skipped lunch',
    regimen: [
      {
        medicineId: 'med-1',
        name: 'Ritalin',
        dosage: '10 mg',
        doses: [{ time: '07:30', status: 'Taken' }],
        isExcludedFromEffects: false,
      },
    ],
    loggedBy: 'guardian-1',
    ...overrides,
  };
}

describe('EffectNoteForm', () => {
  async function setup(
    options: {
      note?: MedicineEffectNote | null;
      maxDate?: string;
      service?: Partial<MedicinesService>;
    } = {},
  ) {
    const service: Partial<MedicinesService> = {
      listDoses: vi.fn(async () => [
        {
          medicineId: 'med-1',
          name: 'Ritalin',
          dosage: '15 mg',
          icon: 'pill',
          color: '#f00',
          date: '2026-03-02',
          time: '07:30:00',
          status: 'Pending' as const,
        },
      ]),
      logEffectNote: vi.fn(async (_c: string, date: string) => savedNote({ date })),
      clearEffectNote: vi.fn(async () => undefined),
      ...options.service,
    };

    await TestBed.configureTestingModule({
      imports: [EffectNoteForm],
      providers: [{ provide: MedicinesService, useValue: service }, LateFailures],
    }).compileComponents();

    const fixture = TestBed.createComponent(EffectNoteForm);
    fixture.componentRef.setInput('childId', 'child-1');
    fixture.componentRef.setInput('date', '2026-03-02');
    fixture.componentRef.setInput('note', options.note ?? null);
    if (options.maxDate !== undefined) {
      fixture.componentRef.setInput('maxDate', options.maxDate);
    }

    const saved = vi.fn();
    const cleared = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.cleared.subscribe(cleared);

    await settle(fixture);
    const compiled = fixture.nativeElement as HTMLElement;

    return { fixture, compiled, service, saved, cleared };
  }

  function group(compiled: HTMLElement, label: string): HTMLElement {
    const found = compiled.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${label}"]`);
    if (!found) {
      throw new Error(`No radio group labelled ${label}`);
    }
    return found;
  }

  function checked(compiled: HTMLElement, label: string): string | undefined {
    return group(compiled, label).querySelector('[aria-checked="true"]')?.textContent?.trim();
  }

  function choose(compiled: HTMLElement, label: string, option: string): void {
    const button = Array.from(group(compiled, label).querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === option,
    );
    button!.click();
  }

  function button(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    );
  }

  function statusText(compiled: HTMLElement): string | undefined {
    return compiled.querySelector('[role="status"]')?.textContent?.trim();
  }

  function alertText(compiled: HTMLElement): string | undefined {
    return compiled.querySelector('[role="alert"]')?.textContent?.trim();
  }

  function dateInput(compiled: HTMLElement): HTMLInputElement {
    return compiled.querySelector<HTMLInputElement>('input[type="date"]')!;
  }

  function woreOffInput(compiled: HTMLElement): HTMLInputElement {
    return compiled.querySelector<HTMLInputElement>('input[type="time"]')!;
  }

  async function type(
    fixture: ComponentFixture<unknown>,
    input: HTMLInputElement,
    value: string,
  ): Promise<void> {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle(fixture);
  }

  it('starts a new day unrated, previews the regimen from the day’s doses and hints at backdating', async () => {
    const { compiled, service } = await setup();

    expect(service.listDoses).toHaveBeenCalledWith('child-1', '2026-03-02', '2026-03-02');
    expect(compiled.textContent).toContain('Ritalin 15 mg');
    expect(compiled.textContent).toContain('not marked');
    expect(compiled.textContent).toContain('A day rated for the first time gets the dosage');
    expect(checked(compiled, 'Focus')).toBe('Not rated');
    expect(checked(compiled, 'Less appetite')).toBe('Not rated');
    expect(button(compiled, 'Clear day')).toBeUndefined();
  });

  it('says a day with no active medicine is a baseline day', async () => {
    const { compiled } = await setup({ service: { listDoses: vi.fn(async () => []) } });

    expect(compiled.textContent).toContain('No medicine this day. It counts as a baseline day.');
  });

  it('saves only what was rated, keeping None apart from unrated', async () => {
    const { fixture, compiled, service, saved } = await setup();

    choose(compiled, 'Focus', 'Good');
    choose(compiled, 'Trouble falling asleep', 'None');
    choose(compiled, 'Mood', 'Poor');
    choose(compiled, 'Mood', 'Not rated');
    const note = compiled.querySelector('textarea')!;
    note.value = ' Great in maths ';
    note.dispatchEvent(new Event('input'));
    await settle(fixture);

    button(compiled, 'Save day')!.click();
    await settle(fixture);

    expect(service.logEffectNote).toHaveBeenCalledWith('child-1', '2026-03-02', {
      effects: [{ area: 'Focus', level: 'Good' }],
      sideEffects: [{ kind: 'TroubleFallingAsleep', severity: 'None' }],
      woreOffAt: null,
      note: 'Great in maths',
    });
    expect(saved).toHaveBeenCalledWith({
      childId: 'child-1',
      value: expect.objectContaining({ date: '2026-03-02' }),
    });
    expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');
  });

  it('refuses to save an empty day without calling the API', async () => {
    const { fixture, compiled, service } = await setup();

    button(compiled, 'Save day')!.click();
    await settle(fixture);

    expect(service.logEffectNote).not.toHaveBeenCalled();
    expect(compiled.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Rate something, give a wear-off time or write a note before saving.',
    );
  });

  it('fills the form from a saved note and shows its stored regimen without fetching doses', async () => {
    const { compiled, service } = await setup({ note: savedNote() });

    expect(service.listDoses).not.toHaveBeenCalled();
    expect(checked(compiled, 'Focus')).toBe('Good');
    expect(checked(compiled, 'Less appetite')).toBe('Moderate');
    expect(compiled.querySelector('textarea')!.value).toBe('Skipped lunch');
    expect(compiled.textContent).toContain('Ritalin 10 mg');
    expect(compiled.textContent).toContain('taken');
    expect(compiled.textContent).not.toContain('A day rated for the first time');
  });

  it('opens the less common side effects when one is rated, and toggles them', async () => {
    const { fixture, compiled } = await setup({
      note: savedNote({ sideEffects: [{ kind: 'Tics', severity: 'Mild' }] }),
    });

    expect(checked(compiled, 'Tics')).toBe('Mild');
    button(compiled, 'Fewer side effects')!.click();
    await settle(fixture);
    expect(compiled.querySelector('[aria-label="Tics"]')).toBeNull();
    button(compiled, 'More side effects')!.click();
    await settle(fixture);
    expect(compiled.querySelector('[aria-label="Tics"]')).not.toBeNull();
  });

  it('clears a saved day', async () => {
    const { fixture, compiled, service, cleared } = await setup({ note: savedNote() });

    button(compiled, 'Clear day')!.click();
    await settle(fixture);

    expect(service.clearEffectNote).toHaveBeenCalledWith('child-1', '2026-03-02');
    expect(cleared).toHaveBeenCalledWith({ childId: 'child-1', value: '2026-03-02' });
  });

  it('shows an error when saving fails', async () => {
    const { fixture, compiled } = await setup({
      service: { logEffectNote: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });

    choose(compiled, 'Focus', 'Okay');
    await settle(fixture);
    button(compiled, 'Save day')!.click();
    await settle(fixture);

    expect(compiled.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Unable to save this day.',
    );
  });

  it('puts no latest day on the date select by default', async () => {
    const { compiled } = await setup();

    expect(dateInput(compiled).getAttribute('max')).toBeNull();
  });

  it('passes the latest rateable day on to the date select', async () => {
    const { compiled } = await setup({ maxDate: '2026-03-02' });

    expect(dateInput(compiled).getAttribute('max')).toBe('2026-03-02');
  });

  it('opens the less common side effects when only some of the rated ones are less common', async () => {
    const { compiled } = await setup({
      note: savedNote({
        sideEffects: [
          { kind: 'ReducedAppetite', severity: 'Moderate' },
          { kind: 'Tics', severity: 'Mild' },
        ],
      }),
    });

    expect(checked(compiled, 'Tics')).toBe('Mild');
    expect(button(compiled, 'Fewer side effects')).toBeDefined();
  });

  it('previews each dose time without seconds', async () => {
    const { fixture } = await setup();

    const regimen = fixture.componentInstance['regimen']();

    expect(regimen).toEqual([
      {
        medicineId: 'med-1',
        name: 'Ritalin',
        dosage: '15 mg',
        doses: [{ time: '07:30', status: 'Pending' }],
      },
    ]);
  });

  it('shows no saved message before a save or after the date changes', async () => {
    const { fixture, compiled } = await setup();

    expect(statusText(compiled)).toBeUndefined();

    choose(compiled, 'Focus', 'Good');
    button(compiled, 'Save day')!.click();
    await settle(fixture);
    expect(statusText(compiled)).toBe('Saved.');

    fixture.componentRef.setInput('date', '2026-03-03');
    await settle(fixture);

    expect(statusText(compiled)).toBeUndefined();
  });

  it('saves a day that only has a wear-off time', async () => {
    const { fixture, compiled, service } = await setup();

    await type(fixture, woreOffInput(compiled), '15:45');
    expect(woreOffInput(compiled).value).toBe('15:45');
    button(compiled, 'Save day')!.click();
    await settle(fixture);

    expect(service.logEffectNote).toHaveBeenCalledWith(
      'child-1',
      '2026-03-02',
      expect.objectContaining({ woreOffAt: '15:45' }),
    );
    expect(alertText(compiled)).toBeUndefined();
  });

  it('shows an error when clearing fails', async () => {
    const { fixture, compiled, cleared } = await setup({
      note: savedNote(),
      service: { clearEffectNote: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });

    button(compiled, 'Clear day')!.click();
    await settle(fixture);

    expect(alertText(compiled)).toBe('Unable to clear this day.');
    expect(cleared).not.toHaveBeenCalled();
  });

  it('hides the saved message as soon as the day is edited again', async () => {
    const { fixture, compiled } = await setup();

    choose(compiled, 'Focus', 'Good');
    button(compiled, 'Save day')!.click();
    await settle(fixture);
    expect(statusText(compiled)).toBe('Saved.');

    choose(compiled, 'Focus', 'Okay');
    await settle(fixture);

    expect(checked(compiled, 'Focus')).toBe('Okay');
    expect(statusText(compiled)).toBeUndefined();
  });

  it('hides the save error as soon as the day is edited again', async () => {
    const { fixture, compiled } = await setup({
      service: { logEffectNote: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });

    choose(compiled, 'Focus', 'Okay');
    await settle(fixture);
    button(compiled, 'Save day')!.click();
    await settle(fixture);
    expect(alertText(compiled)).toBe('Unable to save this day.');

    choose(compiled, 'Focus', 'Good');
    await settle(fixture);

    expect(checked(compiled, 'Focus')).toBe('Good');
    expect(alertText(compiled)).toBeUndefined();
  });

  describe('the actions per child', () => {
    const saveError = 'Unable to save this day.';
    const emptyError = 'Rate something, give a wear-off time or write a note before saving.';

    // One deferred logEffectNote per child, so a test finishes each child's request on its own.
    async function setupPerChild() {
      const pending = new Map<
        string,
        { resolve: (value: MedicineEffectNote) => void; reject: (reason: unknown) => void }
      >();
      const logEffectNote = vi.fn<MedicinesService['logEffectNote']>(
        (childId) =>
          new Promise<MedicineEffectNote>((resolve, reject) => {
            pending.set(childId, { resolve, reject });
          }),
      );
      const result = await setup({ service: { logEffectNote } });

      async function switchTo(childId: string) {
        result.fixture.componentRef.setInput('childId', childId);
        await settle(result.fixture);
      }

      async function save() {
        choose(result.compiled, 'Focus', 'Good');
        await settle(result.fixture);
        button(result.compiled, 'Save day')!.click();
        await settle(result.fixture);
      }

      async function fail(childId: string) {
        pending.get(childId)!.reject(new Error('boom'));
        await settle(result.fixture);
      }

      async function succeed(childId: string) {
        pending.get(childId)!.resolve(savedNote());
        await settle(result.fixture);
      }

      const saveButton = () => button(result.compiled, 'Save day')!;

      return { ...result, switchTo, save, fail, succeed, saveButton };
    }

    it('case 1: shows no error for the new child when the failure came before the switch', async () => {
      const { compiled, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('child-1');
      expect(alertText(compiled)).toBe(saveError);

      await switchTo('child-2');

      expect(alertText(compiled)).toBeUndefined();
    });

    it('case 2: shows no error for the new child when the first child’s save fails after the switch', async () => {
      const { compiled, switchTo, save, fail } = await setupPerChild();

      await save();
      await switchTo('child-2');
      await fail('child-1');

      expect(alertText(compiled)).toBeUndefined();
    });

    it('case 3: keeps the first child’s error off the second child until it fails too, and shows it again on return', async () => {
      const { compiled, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('child-1');
      await switchTo('child-2');
      await save();
      expect(alertText(compiled)).toBeUndefined();
      await fail('child-2');
      expect(alertText(compiled)).toBe(saveError);

      await switchTo('child-1');
      expect(alertText(compiled)).toBe(saveError);
    });

    it('case 3: keeps the nothing-to-save error on the child it was raised for', async () => {
      const { fixture, compiled, switchTo } = await setupPerChild();

      button(compiled, 'Save day')!.click();
      await settle(fixture);
      expect(alertText(compiled)).toBe(emptyError);

      await switchTo('child-2');
      expect(alertText(compiled)).toBeUndefined();

      await switchTo('child-1');
      expect(alertText(compiled)).toBe(emptyError);
    });

    it('case 4: keeps the first child’s Save disabled while pending, and the second child’s enabled', async () => {
      const { switchTo, save, succeed, saveButton } = await setupPerChild();

      await save();
      expect(saveButton().disabled).toBe(true);

      await switchTo('child-2');
      expect(saveButton().disabled).toBe(false);

      await switchTo('child-1');
      expect(saveButton().disabled).toBe(true);

      await succeed('child-1');
      expect(saveButton().disabled).toBe(false);
    });

    it('case 5: shows no Saved. for the second child when the first child’s save succeeds late', async () => {
      const { compiled, switchTo, save, succeed } = await setupPerChild();

      await save();
      await switchTo('child-2');
      await succeed('child-1');

      expect(statusText(compiled)).toBeUndefined();

      await switchTo('child-1');
      expect(statusText(compiled)).toBe('Saved.');
    });

    it('case 6: keeps Saved. for the child on screen when the other child’s save succeeds later', async () => {
      const { compiled, switchTo, save, succeed } = await setupPerChild();

      await save();
      await switchTo('child-2');
      await save();
      await succeed('child-2');
      expect(statusText(compiled)).toBe('Saved.');

      await succeed('child-1');
      expect(statusText(compiled)).toBe('Saved.');

      await switchTo('child-1');
      expect(statusText(compiled)).toBe('Saved.');
    });

    it('case 5: clears the error after a successful save for the same child', async () => {
      const { compiled, switchTo, save, fail, succeed } = await setupPerChild();

      await save();
      await fail('child-1');
      await switchTo('child-2');
      await switchTo('child-1');
      expect(alertText(compiled)).toBe(saveError);

      await save();
      await succeed('child-1');

      expect(alertText(compiled)).toBeUndefined();
    });

    describe('late failures', () => {
      it('reports a save that fails after a switch, once, for the child it was for', async () => {
        const { switchTo, save, fail } = await setupPerChild();
        const lateFailures = TestBed.inject(LateFailures);

        await save();
        await switchTo('child-2');
        await fail('child-1');

        expect(lateFailures.entries()).toEqual([
          { childId: 'child-1', messageKey: 'medicine.effects.form.lateSaveError' },
        ]);
      });

      it('reports nothing when the child stays selected, and shows the in-form error', async () => {
        const { compiled, save, fail } = await setupPerChild();
        const lateFailures = TestBed.inject(LateFailures);

        await save();
        await fail('child-1');

        expect(lateFailures.entries()).toEqual([]);
        expect(alertText(compiled)).toBe(saveError);
      });

      it('A -> B -> A: the form shows its own error and nothing extra is reported', async () => {
        const { compiled, switchTo, save, fail } = await setupPerChild();
        const lateFailures = TestBed.inject(LateFailures);

        await save();
        await switchTo('child-2');
        await switchTo('child-1');
        await fail('child-1');

        expect(alertText(compiled)).toBe(saveError);
        expect(lateFailures.entries()).toEqual([]);
      });

      it('reports nothing for a save that succeeds after a switch', async () => {
        const { switchTo, save, succeed } = await setupPerChild();
        const lateFailures = TestBed.inject(LateFailures);

        await save();
        await switchTo('child-2');
        await succeed('child-1');

        expect(lateFailures.entries()).toEqual([]);
      });

      it('does not report the client-side nothing-to-save refusal', async () => {
        const { fixture, compiled, switchTo } = await setupPerChild();
        const lateFailures = TestBed.inject(LateFailures);

        button(compiled, 'Save day')!.click();
        await settle(fixture);
        await switchTo('child-2');

        expect(lateFailures.entries()).toEqual([]);
      });

      describe('clearing a saved day', () => {
        async function setupClear() {
          const pending: { resolve: () => void; reject: (reason: unknown) => void }[] = [];
          const clearEffectNote = vi.fn<MedicinesService['clearEffectNote']>(
            () => new Promise<void>((resolve, reject) => pending.push({ resolve, reject })),
          );
          const result = await setup({ note: savedNote(), service: { clearEffectNote } });
          const lateFailures = TestBed.inject(LateFailures);
          button(result.compiled, 'Clear day')!.click();
          await settle(result.fixture);
          return { ...result, pending, lateFailures };
        }

        it('reports a clear that fails after a switch', async () => {
          const { fixture, pending, lateFailures } = await setupClear();

          fixture.componentRef.setInput('childId', 'child-2');
          await settle(fixture);
          pending[0].reject(new Error('500'));
          await settle(fixture);

          expect(lateFailures.entries()).toEqual([
            { childId: 'child-1', messageKey: 'medicine.effects.form.lateClearError' },
          ]);
        });

        it('reports nothing when the child stays selected, and shows the in-form error', async () => {
          const { fixture, compiled, pending, lateFailures } = await setupClear();

          pending[0].reject(new Error('500'));
          await settle(fixture);

          expect(lateFailures.entries()).toEqual([]);
          expect(alertText(compiled)).toBe('Unable to clear this day.');
        });

        it('reports nothing for a clear that succeeds after a switch', async () => {
          const { fixture, pending, lateFailures } = await setupClear();

          fixture.componentRef.setInput('childId', 'child-2');
          await settle(fixture);
          pending[0].resolve();
          await settle(fixture);

          expect(lateFailures.entries()).toEqual([]);
        });
      });

      it('throws without a LateFailures provider', async () => {
        TestBed.resetTestingModule();
        await TestBed.configureTestingModule({
          imports: [EffectNoteForm],
          providers: [{ provide: MedicinesService, useValue: {} }],
        }).compileComponents();

        expect(() => TestBed.createComponent(EffectNoteForm)).toThrow();
      });
    });
  });
});
