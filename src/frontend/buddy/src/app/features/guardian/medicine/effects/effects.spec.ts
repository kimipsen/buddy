import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ChildSummary, GuardiansService } from '../../../../core/guardians.service';
import { MedicineEffectNote, MedicinesService } from '../../../../core/medicines.service';
import { LateFailures } from '../../../../shared/late-failures/late-failures';
import { GuardianMedicineEffects } from './effects';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 3; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

function child(id: string, givenName: string): ChildSummary {
  return {
    id,
    name: { givenName, familyName: 'Anderson' },
    guardianLinkId: `link-${id}`,
    kind: 'Parent',
    language: 'en',
    timeZoneId: 'Europe/Copenhagen',
  } as ChildSummary;
}

function note(date: string, overrides: Partial<MedicineEffectNote> = {}): MedicineEffectNote {
  return {
    date,
    effects: [{ area: 'Focus', level: 'Good' }],
    sideEffects: [],
    woreOffAt: null,
    note: '',
    regimen: [
      {
        medicineId: 'med-1',
        name: 'Ritalin',
        dosage: '10 mg',
        doses: [],
        isExcludedFromEffects: false,
      },
    ],
    loggedBy: 'guardian-1',
    ...overrides,
  };
}

describe('GuardianMedicineEffects', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function setup(
    options: { children?: ChildSummary[]; medicines?: Partial<MedicinesService> } = {},
  ) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 15, 9, 0));

    const guardians: Partial<GuardiansService> = {
      listMyChildren: vi.fn(
        async () => options.children ?? [child('c1', 'Alex'), child('c2', 'Sam')],
      ),
    };
    const medicines: Partial<MedicinesService> = {
      listEffectNotes: vi.fn(async () => [note('2026-03-14'), note('2026-03-15')]),
      listDoses: vi.fn(async () => []),
      logEffectNote: vi.fn(async (_c: string, date: string) =>
        note(date, { effects: [{ area: 'Mood', level: 'Okay' }] }),
      ),
      clearEffectNote: vi.fn(async () => undefined),
      ...options.medicines,
    };

    await TestBed.configureTestingModule({
      imports: [GuardianMedicineEffects],
      providers: [
        provideRouter([]),
        { provide: GuardiansService, useValue: guardians },
        { provide: MedicinesService, useValue: medicines },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(GuardianMedicineEffects);
    await settle(fixture);

    return { fixture, compiled: fixture.nativeElement as HTMLElement, medicines };
  }

  async function typeDate(
    compiled: HTMLElement,
    fixture: ComponentFixture<unknown>,
    iso: string,
  ): Promise<void> {
    const input = compiled.querySelector<HTMLInputElement>('app-date-select input')!;
    input.value = iso;
    input.dispatchEvent(new Event('input'));
    await settle(fixture);
  }

  function listCalls(medicines: Partial<MedicinesService>): string[][] {
    return vi.mocked(medicines.listEffectNotes!).mock.calls as string[][];
  }

  function dayListCalls(medicines: Partial<MedicinesService>): string[][] {
    return listCalls(medicines).filter(([, from]) => from !== '2025-12-13');
  }

  function row(compiled: HTMLElement, label: string): HTMLElement {
    return Array.from(compiled.querySelectorAll<HTMLElement>('app-effect-days li')).find(
      (li) => li.querySelector('h4')?.textContent?.trim() === label,
    )!;
  }

  function formDate(compiled: HTMLElement): string {
    return compiled.querySelector<HTMLInputElement>('app-date-select input')!.value;
  }

  function button(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    );
  }

  it('loads 14 days for the list and 92 for the summary, and opens today in the form', async () => {
    const { compiled, medicines } = await setup();

    expect(medicines.listEffectNotes).toHaveBeenCalledWith('c1', '2026-03-02', '2026-03-15');
    expect(medicines.listEffectNotes).toHaveBeenCalledWith('c1', '2025-12-13', '2026-03-15');
    expect(compiled.querySelectorAll('app-effect-days li')).toHaveLength(14);
    expect(compiled.querySelector('app-effect-periods h4')?.textContent?.trim()).toBe(
      'Ritalin 10 mg',
    );
    expect(button(compiled, 'Clear day')).toBeDefined();
  });

  it('reloads both ranges for another child', async () => {
    const { fixture, compiled, medicines } = await setup();

    const select = compiled.querySelector<HTMLSelectElement>('#effectsChildId')!;
    select.value = select.options[1].value;
    select.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(medicines.listEffectNotes).toHaveBeenCalledWith('c2', '2026-03-02', '2026-03-15');
    expect(medicines.listEffectNotes).toHaveBeenCalledWith('c2', '2025-12-13', '2026-03-15');
  });

  it('pages the day list back by 14 days and forward again', async () => {
    const { fixture, compiled, medicines } = await setup();

    expect(button(compiled, 'Next 14 days →')).toBeUndefined();
    button(compiled, '← Previous 14 days')!.click();
    await settle(fixture);

    expect(medicines.listEffectNotes).toHaveBeenCalledWith('c1', '2026-02-16', '2026-03-01');
    button(compiled, 'Next 14 days →')!.click();
    await settle(fixture);
    expect(button(compiled, 'Next 14 days →')).toBeUndefined();
  });

  it('moves the form’s day into the window when paging, so it never edits an unloaded day', async () => {
    const { fixture, compiled } = await setup();
    const formDate = () => compiled.querySelector<HTMLInputElement>('app-date-select input')!.value;

    button(compiled, '← Previous 14 days')!.click();
    await settle(fixture);
    expect(formDate()).toBe('2026-03-01');

    button(compiled, 'Next 14 days →')!.click();
    await settle(fixture);
    expect(formDate()).toBe('2026-03-15');
  });

  it('opens a day from the list in the form', async () => {
    const { fixture, compiled } = await setup();

    compiled.querySelector<HTMLButtonElement>('button[aria-label="Open Sat, Mar 14"]')!.click();
    await settle(fixture);

    expect(compiled.querySelector<HTMLInputElement>('app-date-select input')!.value).toBe(
      '2026-03-14',
    );
  });

  it('limits the form to today and falls back to today for a typed future day', async () => {
    const { fixture, compiled, medicines } = await setup({
      medicines: { listEffectNotes: vi.fn(async () => []) },
    });
    const input = compiled.querySelector<HTMLInputElement>('app-date-select input')!;
    expect(input.getAttribute('max')).toBe('2026-03-15');

    input.value = '2026-03-20';
    input.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(medicines.listDoses).not.toHaveBeenCalledWith('c1', '2026-03-20', '2026-03-20');
    expect(medicines.listEffectNotes).not.toHaveBeenCalledWith('c1', '2026-03-07', '2026-03-20');
  });

  it('shows a saved day in the list and refreshes the summary', async () => {
    const { fixture, compiled, medicines } = await setup({
      medicines: { listEffectNotes: vi.fn(async () => []) },
    });
    const callsBefore = vi.mocked(medicines.listEffectNotes!).mock.calls.length;

    const focus = compiled.querySelector('[role="radiogroup"][aria-label="Mood"]')!;
    Array.from(focus.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Okay')!
      .click();
    await settle(fixture);
    button(compiled, 'Save day')!.click();
    await settle(fixture);

    expect(compiled.querySelector('app-effect-days li')?.textContent).toContain('Mood: Okay');
    expect(vi.mocked(medicines.listEffectNotes!).mock.calls.length).toBe(callsBefore + 1);
  });

  it('hides the form when the notes fail to load, so a save can’t overwrite them', async () => {
    const { compiled } = await setup({
      medicines: { listEffectNotes: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });

    expect(compiled.querySelector('app-effect-note-form')).toBeNull();
    expect(compiled.textContent).toContain('Unable to load the effect notes.');
  });

  it('says so when no child is linked', async () => {
    const { compiled } = await setup({ children: [] });

    expect(compiled.textContent).toContain(
      'Link a child from Settings before rating their medicine.',
    );
  });

  it('reloads the summary after a medicine is switched out of it', async () => {
    const setEffectInclusion = vi.fn(async () => undefined);
    const { fixture, compiled, medicines } = await setup({ medicines: { setEffectInclusion } });
    const summaryLoads = () =>
      vi.mocked(medicines.listEffectNotes!).mock.calls.filter(([, from]) => from === '2025-12-13')
        .length;
    expect(summaryLoads()).toBe(1);

    const toggle = compiled.querySelector<HTMLButtonElement>(
      'app-effect-inclusion button[role="switch"]',
    );
    expect(toggle?.getAttribute('aria-label')).toBe('Include Ritalin in the summary');
    toggle?.click();
    await settle(fixture);

    expect(setEffectInclusion).toHaveBeenCalledWith('c1', 'med-1', false);
    expect(summaryLoads()).toBe(2);
  });

  it('keeps the window when a day inside it is picked', async () => {
    const { fixture, compiled, medicines } = await setup();

    for (const label of ['Mon, Mar 2', 'Sat, Mar 14']) {
      compiled.querySelector<HTMLButtonElement>(`button[aria-label="Open ${label}"]`)!.click();
      await settle(fixture);
    }

    expect(dayListCalls(medicines).map(([, , to]) => to)).toEqual(['2026-03-15']);
    const rows = compiled.querySelectorAll('app-effect-days li');
    expect(rows).toHaveLength(14);
    expect(rows[0].querySelector('h4')?.textContent?.trim()).toBe('Sun, Mar 15');
    expect(rows[13].querySelector('h4')?.textContent?.trim()).toBe('Mon, Mar 2');
    expect(formDate(compiled)).toBe('2026-03-14');
  });

  it('moves the window to end on a day picked outside it', async () => {
    const { fixture, compiled, medicines } = await setup();

    await typeDate(compiled, fixture, '2026-02-20');
    expect(medicines.listEffectNotes).toHaveBeenCalledWith('c1', '2026-02-07', '2026-02-20');
    expect(formDate(compiled)).toBe('2026-02-20');

    button(compiled, '← Previous 14 days')!.click();
    await settle(fixture);
    expect(medicines.listEffectNotes).toHaveBeenCalledWith('c1', '2026-01-24', '2026-02-06');

    await typeDate(compiled, fixture, '2026-02-25');
    expect(medicines.listEffectNotes).toHaveBeenCalledWith('c1', '2026-02-12', '2026-02-25');
    expect(formDate(compiled)).toBe('2026-02-25');
  });

  it('clamps a forward page at today and keeps the selected day in the window', async () => {
    const { fixture, compiled, medicines } = await setup();

    button(compiled, '← Previous 14 days')!.click();
    await settle(fixture);
    await typeDate(compiled, fixture, '2026-03-05');
    expect(medicines.listEffectNotes).toHaveBeenCalledWith('c1', '2026-02-20', '2026-03-05');

    button(compiled, 'Next 14 days →')!.click();
    await settle(fixture);
    const last = dayListCalls(medicines).at(-1);
    expect(last).toEqual(['c1', '2026-03-02', '2026-03-15']);
    expect(formDate(compiled)).toBe('2026-03-05');
    expect(button(compiled, 'Next 14 days →')).toBeUndefined();

    button(compiled, '← Previous 14 days')!.click();
    await settle(fixture);
    await typeDate(compiled, fixture, '2026-03-02');
    button(compiled, 'Next 14 days →')!.click();
    await settle(fixture);
    expect(dayListCalls(medicines).at(-1)).toEqual(['c1', '2026-03-02', '2026-03-15']);
    expect(formDate(compiled)).toBe('2026-03-02');
  });

  it('keeps the other days when a day is saved', async () => {
    const { fixture, compiled } = await setup();

    compiled.querySelector<HTMLButtonElement>('button[aria-label="Open Sat, Mar 14"]')!.click();
    await settle(fixture);
    const mood = compiled.querySelector('[role="radiogroup"][aria-label="Mood"]')!;
    Array.from(mood.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Okay')!
      .click();
    await settle(fixture);
    button(compiled, 'Save day')!.click();
    await settle(fixture);

    expect(row(compiled, 'Sun, Mar 15').textContent).toContain('Focus: Good');
    expect(row(compiled, 'Sat, Mar 14').textContent).toContain('Mood: Okay');
  });

  it('drops a cleared day and keeps the others', async () => {
    const { fixture, compiled, medicines } = await setup();
    const summaryLoads = () => listCalls(medicines).filter(([, from]) => from === '2025-12-13');
    expect(summaryLoads()).toHaveLength(1);

    button(compiled, 'Clear day')!.click();
    await settle(fixture);

    expect(medicines.clearEffectNote).toHaveBeenCalledWith('c1', '2026-03-15');
    expect(row(compiled, 'Sun, Mar 15').textContent).toContain('Not rated');
    expect(row(compiled, 'Sun, Mar 15').textContent).not.toContain('Focus: Good');
    expect(row(compiled, 'Sat, Mar 14').textContent).toContain('Focus: Good');
    expect(summaryLoads()).toHaveLength(2);
  });

  describe('a save that finishes after switching child', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((r) => (resolve = r));
      return { promise, resolve };
    }

    const isPeriod = ([, from]: string[]) => from === '2025-12-13';

    // c1 answers with whatever the late request stored; c2 has its own notes.
    function perChildList(c1: () => MedicineEffectNote[], c2: MedicineEffectNote[]) {
      return vi.fn(async (childId: string) => (childId === 'c1' ? c1() : c2));
    }

    async function switchTo(
      fixture: ComponentFixture<unknown>,
      compiled: HTMLElement,
      index: number,
    ): Promise<void> {
      const select = compiled.querySelector<HTMLSelectElement>('#effectsChildId')!;
      select.value = select.options[index].value;
      select.dispatchEvent(new Event('change'));
      await settle(fixture);
    }

    it('keeps the other child’s days when a note is saved late', async () => {
      const save = deferred<MedicineEffectNote>();
      let saved = false;
      const lateNote = note('2026-03-15', { effects: [{ area: 'Mood', level: 'Okay' }] });
      const { fixture, compiled, medicines } = await setup({
        medicines: {
          listEffectNotes: perChildList(
            () => [note('2026-03-14'), saved ? lateNote : note('2026-03-15')],
            [note('2026-03-14')],
          ),
          logEffectNote: vi.fn(() => save.promise),
        },
      });

      button(compiled, 'Save day')!.click();
      expect(medicines.logEffectNote).toHaveBeenCalledWith('c1', '2026-03-15', expect.anything());
      await switchTo(fixture, compiled, 1);
      const periodLoads = listCalls(medicines).filter(isPeriod).length;
      saved = true;
      save.resolve(lateNote);
      await settle(fixture);

      expect(row(compiled, 'Sun, Mar 15').textContent).toContain('Not rated');
      expect(row(compiled, 'Sat, Mar 14').textContent).toContain('Focus: Good');
      expect(formDate(compiled)).toBe('2026-03-15');
      expect(listCalls(medicines).filter(isPeriod)).toHaveLength(periodLoads);

      await switchTo(fixture, compiled, 0);
      expect(row(compiled, 'Sun, Mar 15').textContent).toContain('Mood: Okay');
    });

    it('keeps the other child’s days when a note is cleared late', async () => {
      const clear = deferred<void>();
      let cleared = false;
      const { fixture, compiled, medicines } = await setup({
        medicines: {
          listEffectNotes: perChildList(
            () => (cleared ? [note('2026-03-14')] : [note('2026-03-14'), note('2026-03-15')]),
            [note('2026-03-14'), note('2026-03-15')],
          ),
          clearEffectNote: vi.fn(() => clear.promise),
        },
      });

      button(compiled, 'Clear day')!.click();
      await switchTo(fixture, compiled, 1);
      const periodLoads = listCalls(medicines).filter(isPeriod).length;
      cleared = true;
      clear.resolve();
      await settle(fixture);

      expect(row(compiled, 'Sun, Mar 15').textContent).toContain('Focus: Good');
      expect(listCalls(medicines).filter(isPeriod)).toHaveLength(periodLoads);

      await switchTo(fixture, compiled, 0);
      expect(row(compiled, 'Sun, Mar 15').textContent).toContain('Not rated');
    });
  });

  describe('an inclusion change that fails after switching child', () => {
    it('shows an alert naming the first child and nothing in the second child’s summary', async () => {
      let reject!: (reason: unknown) => void;
      const setEffectInclusion = vi.fn(() => new Promise<void>((_resolve, rej) => (reject = rej)));
      const { fixture, compiled } = await setup({ medicines: { setEffectInclusion } });

      compiled
        .querySelector<HTMLButtonElement>('app-effect-inclusion button[role="switch"]')!
        .click();
      await settle(fixture);
      expect(setEffectInclusion).toHaveBeenCalledWith('c1', 'med-1', false);

      // The real periodNotes reload: the template tears <app-effect-inclusion> down while it
      // loads Sam's summary, so its childId input never changes.
      const select = compiled.querySelector<HTMLSelectElement>('#effectsChildId')!;
      select.value = select.options[1].value;
      select.dispatchEvent(new Event('change'));
      await settle(fixture);
      reject(new Error('500'));
      await settle(fixture);

      const alerts = Array.from(compiled.querySelectorAll('[role="alert"]')).map((a) =>
        a.textContent?.trim(),
      );
      expect(alerts.some((t) => t?.includes('Unable to save the medicine choice for Alex.'))).toBe(
        true,
      );
      expect(compiled.textContent).not.toContain('Could not save the change. Try again.');
      expect(fixture.debugElement.injector.get(LateFailures).entries()).toEqual([
        { childId: 'c1', messageKey: 'medicine.effects.inclusion.lateSaveError' },
      ]);
    });

    it('shows the alert for a day save that fails late, and dismisses it', async () => {
      let reject!: (reason: unknown) => void;
      const logEffectNote = vi.fn(
        () => new Promise<MedicineEffectNote>((_r, rej) => (reject = rej)),
      );
      const { fixture, compiled } = await setup({ medicines: { logEffectNote } });

      button(compiled, 'Save day')!.click();
      await settle(fixture);
      const select = compiled.querySelector<HTMLSelectElement>('#effectsChildId')!;
      select.value = select.options[1].value;
      select.dispatchEvent(new Event('change'));
      await settle(fixture);
      reject(new Error('500'));
      await settle(fixture);

      const alert = Array.from(compiled.querySelectorAll('[role="alert"]')).find((a) =>
        a.textContent?.includes('Unable to save the day for Alex.'),
      );
      expect(alert).toBeDefined();
      alert!.querySelector('button')!.click();
      await settle(fixture);

      expect(compiled.textContent).not.toContain('Unable to save the day for Alex.');
    });
  });

  it('prints the page', async () => {
    const { compiled } = await setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);

    try {
      button(compiled, 'Print')!.click();
      expect(print).toHaveBeenCalledTimes(1);
    } finally {
      print.mockRestore();
    }
  });
});
