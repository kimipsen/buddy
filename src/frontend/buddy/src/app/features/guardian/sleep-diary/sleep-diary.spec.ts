import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FeaturesService } from '../../../core/features.service';
import { ChildSummary, GuardiansService } from '../../../core/guardians.service';
import { Night, NightDutyService } from '../../../core/night-duty.service';
import {
  SleepDiaryEntries,
  SleepDiaryService,
  SleepEntry,
} from '../../../core/sleep-diary.service';
import { TranslationService } from '../../../core/i18n/translation.service';
import { GuardianSleepDiary } from './sleep-diary';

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

function entry(date: string, bedTime: string): SleepEntry {
  return {
    date,
    isWeekend: false,
    loggedBy: 'g',
    routineStartTime: null,
    ritualStartTime: null,
    ritualEndTime: null,
    bedTime,
    fellAsleepTime: null,
    nightWakeUps: [],
    morningWakeTime: null,
    isTired: false,
    naps: [],
    totalSleepMinutes: null,
    remarks: '',
  };
}

function plannedNight(date: string, guardianId: string, note = ''): Night {
  return {
    date,
    status: {
      kind: 2,
      entry: { responsible: { kind: 0, guardianId }, note },
      source: 'Pattern',
      scheduled: null,
    },
  } as Night;
}

describe('GuardianSleepDiary', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function setup(
    options: {
      children?: ChildSummary[];
      sleepDiary?: Partial<SleepDiaryService>;
      nightDuty?: Partial<NightDutyService>;
      nightDutyEnabled?: boolean;
      listChildGuardians?: GuardiansService['listChildGuardians'];
    } = {},
  ) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 15, 9, 0));

    const guardians: Partial<GuardiansService> = {
      listMyChildren: vi.fn(
        async () => options.children ?? [child('c1', 'Alex'), child('c2', 'Sam')],
      ),
      listChildGuardians: vi.fn(
        options.listChildGuardians ??
          (async () =>
            [{ id: 'g-mom', name: { givenName: 'Mona', familyName: 'Anderson' } }] as Awaited<
              ReturnType<GuardiansService['listChildGuardians']>
            >),
      ),
    };
    const nightDuty: Partial<NightDutyService> = {
      listNights: vi.fn(async () => []),
      ...options.nightDuty,
    };
    const features: Partial<FeaturesService> = {
      enabled: vi.fn(() => options.nightDutyEnabled ?? true),
    };
    const sleepDiary: Partial<SleepDiaryService> = {
      listEntries: vi.fn(async () => ({
        sleepHygieneNotes: 'Curtains',
        entries: [entry('2026-03-14', '20:30'), entry('2026-03-15', '21:00')],
      })),
      listShareLinks: vi.fn(async () => []),
      logEntry: vi.fn(async (_c: string, date: string) => entry(date, '19:45')),
      clearEntry: vi.fn(async () => undefined),
      updateHygieneNotes: vi.fn(async () => undefined),
      ...options.sleepDiary,
    };

    await TestBed.configureTestingModule({
      imports: [GuardianSleepDiary],
      providers: [
        provideRouter([]),
        { provide: GuardiansService, useValue: guardians },
        { provide: SleepDiaryService, useValue: sleepDiary },
        { provide: NightDutyService, useValue: nightDuty },
        { provide: FeaturesService, useValue: features },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(GuardianSleepDiary);
    await settle(fixture);

    return {
      fixture,
      compiled: fixture.nativeElement as HTMLElement,
      sleepDiary,
      nightDuty,
      guardians,
    };
  }

  function bedTimeInput(compiled: HTMLElement): HTMLInputElement {
    return compiled.querySelector('app-sleep-entry-form [aria-label="Lies down to sleep"]')!;
  }

  function type(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function button(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(compiled.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === text,
    );
  }

  async function pickDate(
    fixture: ComponentFixture<unknown>,
    compiled: HTMLElement,
    date: string,
  ): Promise<void> {
    type(compiled.querySelector<HTMLInputElement>('[aria-label="Night of"]')!, date);
    await settle(fixture);
  }

  const rowsOf = (compiled: HTMLElement) => compiled.querySelectorAll('app-sleep-history tbody tr');

  it('loads the first child’s last 14 nights and opens tonight in the form', async () => {
    const { compiled, sleepDiary } = await setup();

    expect(sleepDiary.listEntries).toHaveBeenCalledWith('c1', '2026-03-02', '2026-03-15');
    expect(compiled.querySelectorAll('app-sleep-history tbody tr')).toHaveLength(14);
    expect(bedTimeInput(compiled).value).toBe('21:00');
    expect(compiled.querySelector<HTMLTextAreaElement>('#sleepHygieneNotes')!.value).toBe(
      'Curtains',
    );
  });

  it('opens a night picked in the history', async () => {
    const { fixture, compiled } = await setup();

    // Newest first: the second row is 14 March.
    const rows = compiled.querySelectorAll('app-sleep-history tbody tr');
    (rows[1].querySelector('button') as HTMLButtonElement).click();
    await settle(fixture);

    expect(bedTimeInput(compiled).value).toBe('20:30');
  });

  it('opens a night picked in the phone night list', async () => {
    const { fixture, compiled } = await setup();

    const nights = compiled.querySelectorAll('app-sleep-history ul > li');
    expect(nights).toHaveLength(14);
    (nights[1].querySelector('button') as HTMLButtonElement).click();
    await settle(fixture);

    expect(bedTimeInput(compiled).value).toBe('20:30');
    expect(nights[1].getAttribute('aria-current')).toBe('date');
  });

  it('pages back 14 nights, and only forward up to today', async () => {
    const { fixture, compiled, sleepDiary } = await setup();
    const button = (text: string) =>
      Array.from(compiled.querySelectorAll('button')).find((b) => b.textContent?.trim() === text);

    expect(button('Next 14 nights')).toBeUndefined();
    button('Previous 14 nights')!.click();
    await settle(fixture);

    expect(sleepDiary.listEntries).toHaveBeenLastCalledWith('c1', '2026-02-16', '2026-03-01');
    expect(button('Next 14 nights')).toBeDefined();
  });

  it('switches child', async () => {
    const { fixture, compiled, sleepDiary } = await setup();

    const select = compiled.querySelector<HTMLSelectElement>('#sleepDiaryChildId')!;
    select.value = select.options[1].value;
    select.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(sleepDiary.listEntries).toHaveBeenLastCalledWith('c2', '2026-03-02', '2026-03-15');
    expect(sleepDiary.listShareLinks).toHaveBeenLastCalledWith('c2');
  });

  describe('print link', () => {
    const printLink = (compiled: HTMLElement) =>
      compiled.querySelector<HTMLAnchorElement>('a[href^="/guardian/sleep-diary/print/"]');

    it('opens the print page with the shown window, and follows paging and the child', async () => {
      const { fixture, compiled } = await setup();

      expect(printLink(compiled)!.textContent?.trim()).toBe('Print');
      expect(printLink(compiled)!.getAttribute('href')).toBe(
        '/guardian/sleep-diary/print/c1?from=2026-03-02&to=2026-03-15',
      );

      Array.from(compiled.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === 'Previous 14 nights')!
        .click();
      await settle(fixture);

      expect(printLink(compiled)!.getAttribute('href')).toBe(
        '/guardian/sleep-diary/print/c1?from=2026-02-16&to=2026-03-01',
      );

      const select = compiled.querySelector<HTMLSelectElement>('#sleepDiaryChildId')!;
      select.value = select.options[1].value;
      select.dispatchEvent(new Event('change'));
      await settle(fixture);

      expect(printLink(compiled)!.getAttribute('href')).toBe(
        '/guardian/sleep-diary/print/c2?from=2026-02-16&to=2026-03-01',
      );
    });
  });

  it('shows a saved night in the history without reloading', async () => {
    const { fixture, compiled, sleepDiary } = await setup();

    const rows = compiled.querySelectorAll('app-sleep-history tbody tr');
    (rows[2].querySelector('button') as HTMLButtonElement).click();
    await settle(fixture);
    Array.from(compiled.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Save night')!
      .click();
    await settle(fixture);

    expect(sleepDiary.logEntry).toHaveBeenCalledWith('c1', '2026-03-13', expect.anything());
    expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
    expect(compiled.querySelectorAll('app-sleep-history tbody tr')[2].textContent).toContain(
      '7:45',
    );
  });

  describe('picking a night', () => {
    it('keeps the window for a night on its first or last day', async () => {
      const { fixture, compiled, sleepDiary } = await setup();

      await pickDate(fixture, compiled, '2026-03-02');
      expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
      expect(bedTimeInput(compiled).value).toBe('');

      await pickDate(fixture, compiled, '2026-03-15');
      expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
      expect(bedTimeInput(compiled).value).toBe('21:00');
    });

    it('moves the window to end on a night before it', async () => {
      const { fixture, compiled, sleepDiary } = await setup();

      await pickDate(fixture, compiled, '2026-03-01');

      expect(sleepDiary.listEntries).toHaveBeenCalledTimes(2);
      expect(sleepDiary.listEntries).toHaveBeenLastCalledWith('c1', '2026-02-16', '2026-03-01');
    });

    it('moves the window to end on a night after it', async () => {
      const { fixture, compiled, sleepDiary } = await setup();

      await pickDate(fixture, compiled, '2026-03-01');
      await pickDate(fixture, compiled, '2026-03-16');

      expect(sleepDiary.listEntries).toHaveBeenCalledTimes(3);
      expect(sleepDiary.listEntries).toHaveBeenLastCalledWith('c1', '2026-03-03', '2026-03-16');
    });
  });

  it('never pages past today', async () => {
    const { fixture, compiled, sleepDiary } = await setup();

    await pickDate(fixture, compiled, '2026-03-01');
    await pickDate(fixture, compiled, '2026-03-05');
    button(compiled, 'Next 14 nights')!.click();
    await settle(fixture);

    expect(sleepDiary.listEntries).toHaveBeenLastCalledWith('c1', '2026-03-02', '2026-03-15');
    expect(button(compiled, 'Next 14 nights')).toBeUndefined();
  });

  it('replaces a re-saved night and keeps the others', async () => {
    const { fixture, compiled, sleepDiary } = await setup();

    button(compiled, 'Save night')!.click();
    await settle(fixture);

    expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
    expect(rowsOf(compiled)[0].textContent).toContain('7:45');
    expect(rowsOf(compiled)[1].textContent).toContain('8:30');
    const loaded = (
      fixture.componentInstance as unknown as { loaded(): SleepDiaryEntries }
    ).loaded();
    expect(loaded.entries).toHaveLength(2);
    expect(loaded.entries.find((e) => e.date === '2026-03-15')!.bedTime).toBe('19:45');
  });

  it('removes a cleared night and keeps the others', async () => {
    const { fixture, compiled, sleepDiary } = await setup();

    (rowsOf(compiled)[1].querySelector('button') as HTMLButtonElement).click();
    await settle(fixture);
    button(compiled, 'Clear this night')!.click();
    await settle(fixture);

    expect(sleepDiary.clearEntry).toHaveBeenCalledWith('c1', '2026-03-14');
    expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
    expect(rowsOf(compiled)[1].textContent).not.toContain('8:30');
    expect(rowsOf(compiled)[0].textContent).toContain('9:00');
  });

  it('keeps the saved notes without reloading', async () => {
    const { fixture, compiled, sleepDiary } = await setup();

    type(compiled.querySelector<HTMLTextAreaElement>('#sleepHygieneNotes')!, 'Blackout blinds');
    await settle(fixture);
    button(compiled, 'Save notes')!.click();
    await settle(fixture);

    expect(sleepDiary.updateHygieneNotes).toHaveBeenCalledWith('c1', 'Blackout blinds');
    expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
    expect(compiled.querySelector('[role="status"]')).not.toBeNull();
    expect(button(compiled, 'Save notes')!.disabled).toBe(true);
  });

  describe('a save that finishes after switching child', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((r) => (resolve = r));
      return { promise, resolve };
    }

    // c1 and c2 each have their own history; c1's list answers with whatever the late save stored.
    function perChildList(c1: () => SleepDiaryEntries, c2Extra: SleepEntry[] = []) {
      return vi.fn(async (childId: string): Promise<SleepDiaryEntries> => {
        if (childId === 'c1') {
          return c1();
        }
        return {
          sleepHygieneNotes: 'Sam notes',
          entries: [entry('2026-03-14', '22:15'), ...c2Extra],
        };
      });
    }

    async function switchTo(
      fixture: ComponentFixture<unknown>,
      compiled: HTMLElement,
      index: number,
    ): Promise<void> {
      const select = compiled.querySelector<HTMLSelectElement>('#sleepDiaryChildId')!;
      select.value = select.options[index].value;
      select.dispatchEvent(new Event('change'));
      await settle(fixture);
    }

    function expectChild2Untouched(compiled: HTMLElement, fixture: ComponentFixture<unknown>) {
      const rows = rowsOf(compiled);
      expect(rows).toHaveLength(14);
      expect(rows[1].textContent).toContain('10:15');
      expect(rows[0].textContent).not.toContain('7:45');
      expect(compiled.querySelector<HTMLTextAreaElement>('#sleepHygieneNotes')!.value).toBe(
        'Sam notes',
      );
      expect(
        (fixture.componentInstance as unknown as { selectedDate(): string }).selectedDate(),
      ).toBe('2026-03-15');
    }

    it('keeps the other child’s history when a night is saved late', async () => {
      const save = deferred<SleepEntry>();
      let saved = false;
      const { fixture, compiled } = await setup({
        sleepDiary: {
          listEntries: perChildList(() => ({
            sleepHygieneNotes: 'Curtains',
            entries: saved ? [entry('2026-03-15', '19:45')] : [],
          })),
          logEntry: vi.fn(() => save.promise),
        },
      });

      button(compiled, 'Save night')!.click();
      await switchTo(fixture, compiled, 1);
      saved = true;
      save.resolve(entry('2026-03-15', '19:45'));
      await settle(fixture);

      expectChild2Untouched(compiled, fixture);

      await switchTo(fixture, compiled, 0);
      expect(rowsOf(compiled)[0].textContent).toContain('7:45');
    });

    it('keeps the other child’s history when a night is cleared late', async () => {
      const clear = deferred<void>();
      let cleared = false;
      const { fixture, compiled } = await setup({
        sleepDiary: {
          // Sam has a 15 March night too, so applying the clear to Sam would remove it.
          listEntries: perChildList(
            () => ({
              sleepHygieneNotes: 'Curtains',
              entries: cleared ? [] : [entry('2026-03-15', '21:00')],
            }),
            [entry('2026-03-15', '23:30')],
          ),
          clearEntry: vi.fn(() => clear.promise),
        },
      });

      button(compiled, 'Clear this night')!.click();
      await switchTo(fixture, compiled, 1);
      cleared = true;
      clear.resolve();
      await settle(fixture);

      expectChild2Untouched(compiled, fixture);
      expect(rowsOf(compiled)[0].textContent).toContain('11:30');

      await switchTo(fixture, compiled, 0);
      expect(rowsOf(compiled)[0].textContent).not.toContain('9:00');
    });

    it('keeps the other child’s notes when notes are saved late', async () => {
      const save = deferred<void>();
      let notes = 'Curtains';
      const { fixture, compiled } = await setup({
        sleepDiary: {
          listEntries: perChildList(() => ({ sleepHygieneNotes: notes, entries: [] })),
          updateHygieneNotes: vi.fn(() => save.promise),
        },
      });

      type(compiled.querySelector<HTMLTextAreaElement>('#sleepHygieneNotes')!, 'Blackout blinds');
      await settle(fixture);
      button(compiled, 'Save notes')!.click();
      await switchTo(fixture, compiled, 1);
      notes = 'Blackout blinds';
      save.resolve();
      await settle(fixture);

      expectChild2Untouched(compiled, fixture);

      await switchTo(fixture, compiled, 0);
      expect(compiled.querySelector<HTMLTextAreaElement>('#sleepHygieneNotes')!.value).toBe(
        'Blackout blinds',
      );
    });
  });

  it('does not reload when the child and window come back the same', async () => {
    const { fixture, compiled, sleepDiary } = await setup();
    const select = compiled.querySelector<HTMLSelectElement>('#sleepDiaryChildId')!;

    select.value = select.options[1].value;
    select.dispatchEvent(new Event('change'));
    select.value = select.options[0].value;
    select.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(sleepDiary.listEntries).toHaveBeenCalledTimes(1);
    expect(rowsOf(compiled)).toHaveLength(14);
  });

  it('shows empty notes while the first load is pending', async () => {
    const { compiled } = await setup({
      sleepDiary: { listEntries: vi.fn(() => new Promise<SleepDiaryEntries>(() => undefined)) },
    });

    expect(compiled.querySelector<HTMLTextAreaElement>('#sleepHygieneNotes')!.value).toBe('');
  });

  it('keeps the form mounted but read-only while another window loads', async () => {
    let resolveSecond: (value: { sleepHygieneNotes: string; entries: SleepEntry[] }) => void = () =>
      undefined;
    const listEntries = vi
      .fn()
      .mockResolvedValueOnce({ sleepHygieneNotes: '', entries: [] })
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));
    const { fixture, compiled } = await setup({ sleepDiary: { listEntries } });
    const save = () =>
      Array.from(compiled.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save night',
      ) as HTMLButtonElement;

    expect(save().disabled).toBe(false);
    Array.from(compiled.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Previous 14 nights')!
      .click();
    await settle(fixture);

    expect(save().disabled).toBe(true);

    resolveSecond({ sleepHygieneNotes: '', entries: [] });
    await settle(fixture);
    expect(save().disabled).toBe(false);
  });

  it('asks the guardian to link a child first', async () => {
    const { compiled } = await setup({ children: [] });

    expect(compiled.textContent).toContain(
      'Link a child from Settings before keeping a sleep diary.',
    );
  });

  it('shows an error when the diary fails to load', async () => {
    const { compiled } = await setup({
      sleepDiary: { listEntries: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });

    expect(compiled.textContent).toContain('Unable to load the sleep diary.');
    // A blank form here would let one Save overwrite a night the guardian can't see.
    expect(compiled.querySelector('app-sleep-entry-form')).toBeNull();
    expect(compiled.querySelector('app-hygiene-notes')).toBeNull();
  });

  describe('night duty', () => {
    function headers(compiled: HTMLElement): string[] {
      return Array.from(compiled.querySelectorAll('app-sleep-history thead th')).map(
        (th) => th.textContent?.trim() ?? '',
      );
    }

    it('shows who was on duty and the note next to each logged night', async () => {
      const { compiled, nightDuty, guardians } = await setup({
        nightDuty: {
          listNights: vi.fn(async () => [
            plannedNight('2026-03-15', 'g-mom', 'Screen night'),
            plannedNight('2026-03-14', 'g-gone'),
            // Not logged in the diary: nothing extra on that row.
            plannedNight('2026-03-13', 'g-mom', 'Unlogged note'),
          ]),
        },
      });

      expect(nightDuty.listNights).toHaveBeenCalledTimes(1);
      expect(nightDuty.listNights).toHaveBeenCalledWith('c1', '2026-03-02', '2026-03-15');
      expect(guardians.listChildGuardians).toHaveBeenCalledWith('c1');
      expect(headers(compiled)).toContain('On duty');
      const rows = compiled.querySelectorAll('app-sleep-history tbody tr');
      const cell = (row: number) =>
        rows[row]
          .querySelector('[data-testid="night-duty-cell"]')
          ?.textContent?.replace(/\s+/g, ' ')
          .trim();
      expect(cell(0)).toBe('👤 Mona Screen night');
      // A guardian whose name can't be resolved any more.
      expect(cell(1)).toBe('👤 A guardian');
      expect(rows[2].textContent).not.toContain('Unlogged note');
      expect(rows[2].querySelector('td')?.getAttribute('colspan')).toBe('8');
    });

    it('names an unnamed babysitter and a sleepover host, and a night without a note', async () => {
      const night = (date: string, responsible: object): Night =>
        ({
          date,
          status: { kind: 2, entry: { responsible }, source: 'Override', scheduled: null },
        }) as Night;
      const { compiled } = await setup({
        nightDuty: {
          listNights: vi.fn(async () => [
            night('2026-03-15', { kind: 1, guardianId: 'g-mom', babysitterId: 'b1' }),
            night('2026-03-14', { kind: 2, hostName: 'Grandma', location: '', contactInfo: '' }),
          ]),
        },
      });

      const cells = compiled.querySelectorAll('[data-testid="night-duty-cell"]');
      expect(cells[0].textContent?.replace(/\s+/g, ' ').trim()).toBe('🧑‍🍼 Babysitter');
      expect(cells[1].textContent?.replace(/\s+/g, ' ').trim()).toBe('🛏️ Sleepover: Grandma');
    });

    it('leaves a logged night without a night entry blank', async () => {
      const { compiled } = await setup({
        nightDuty: { listNights: vi.fn(async () => [plannedNight('2026-03-15', 'g-mom')]) },
      });

      const rows = compiled.querySelectorAll('app-sleep-history tbody tr');
      expect(rows[1].querySelector('[data-testid="night-duty-cell"]')?.textContent?.trim()).toBe(
        '',
      );
    });

    it('still names nobody when the guardian names fail to load', async () => {
      const { compiled } = await setup({
        listChildGuardians: async () => {
          throw new Error('boom');
        },
        nightDuty: { listNights: vi.fn(async () => [plannedNight('2026-03-15', 'g-mom')]) },
      });

      expect(
        compiled.querySelector('[data-testid="night-duty-cell"]')?.textContent?.trim(),
      ).toContain('A guardian');
    });

    it('hides the column, and keeps the diary, when night duty can’t be read', async () => {
      const { compiled } = await setup({
        nightDuty: {
          listNights: vi.fn(async () => {
            throw new Error('404');
          }),
        },
      });

      expect(headers(compiled)).not.toContain('On duty');
      expect(compiled.querySelector('[data-testid="night-duty-cell"]')).toBeNull();
      expect(compiled.textContent).not.toContain('Unable to load the sleep diary.');
      expect(compiled.querySelectorAll('app-sleep-history tbody tr')).toHaveLength(14);
    });

    it('doesn’t ask for night duty when the feature is off', async () => {
      const { compiled, nightDuty } = await setup({ nightDutyEnabled: false });

      expect(nightDuty.listNights).not.toHaveBeenCalled();
      expect(headers(compiled)).not.toContain('On duty');
    });
  });

  describe('a save that fails after the child changed (late failures)', () => {
    const alerts = (compiled: HTMLElement) =>
      Array.from(compiled.querySelectorAll('app-late-failures [role="alert"]'));

    async function pick(fixture: ComponentFixture<unknown>, compiled: HTMLElement, index: number) {
      const select = compiled.querySelector<HTMLSelectElement>('#sleepDiaryChildId')!;
      select.value = select.options[index].value;
      select.dispatchEvent(new Event('change'));
      await settle(fixture);
    }

    // Every logEntry stays pending until the test rejects it.
    async function setupPending() {
      const rejects: ((reason: unknown) => void)[] = [];
      const ctx = await setup({
        sleepDiary: {
          logEntry: vi.fn(() => new Promise<SleepEntry>((_res, rej) => rejects.push(rej))),
        },
      });

      async function save() {
        type(bedTimeInput(ctx.compiled), '20:00');
        await settle(ctx.fixture);
        button(ctx.compiled, 'Save night')!.click();
        await settle(ctx.fixture);
      }
      async function fail(index: number) {
        rejects[index](new Error('500'));
        await settle(ctx.fixture);
      }

      return { ...ctx, save, fail };
    }

    it('names the child in an alert, keeps the other child’s form clean, and goes away on dismiss', async () => {
      const { fixture, compiled, save, fail } = await setupPending();

      await save();
      await pick(fixture, compiled, 1);
      await fail(0);

      expect(alerts(compiled)).toHaveLength(1);
      expect(alerts(compiled)[0].textContent).toContain('Unable to save the night for Alex.');
      expect(compiled.querySelector('app-sleep-entry-form')?.textContent).not.toContain(
        'Unable to save this night.',
      );

      (alerts(compiled)[0].querySelector('button') as HTMLButtonElement).click();
      await settle(fixture);

      expect(alerts(compiled)).toHaveLength(0);
    });

    it('drops the alert when the named child is selected again', async () => {
      const { fixture, compiled, save, fail } = await setupPending();

      await save();
      await pick(fixture, compiled, 1);
      await fail(0);
      expect(alerts(compiled)).toHaveLength(1);

      await pick(fixture, compiled, 0);

      expect(alerts(compiled)).toHaveLength(0);
    });

    it('shows two alerts for two children', async () => {
      const rejects: ((reason: unknown) => void)[] = [];
      const ctx = await setup({
        children: [child('c1', 'Alex'), child('c2', 'Sam'), child('c3', 'Robin')],
        sleepDiary: {
          logEntry: vi.fn(() => new Promise<SleepEntry>((_res, rej) => rejects.push(rej))),
        },
      });
      const { fixture, compiled } = ctx;
      const save = async () => {
        type(bedTimeInput(compiled), '20:00');
        await settle(fixture);
        button(compiled, 'Save night')!.click();
        await settle(fixture);
      };

      await save();
      await pick(fixture, compiled, 1);
      await save();
      await pick(fixture, compiled, 2);
      rejects[0](new Error('500'));
      rejects[1](new Error('500'));
      await settle(fixture);

      const texts = alerts(compiled).map((a) => a.textContent);
      expect(texts).toHaveLength(2);
      expect(texts.some((t) => t?.includes('for Alex.'))).toBe(true);
      expect(texts.some((t) => t?.includes('for Sam.'))).toBe(true);
    });

    it('shows nothing when the failure arrives while the child is still selected', async () => {
      const { compiled, save, fail } = await setupPending();

      await save();
      await fail(0);

      expect(alerts(compiled)).toHaveLength(0);
      expect(compiled.textContent).toContain('Unable to save this night.');
    });

    it('says it in Danish', async () => {
      const { fixture, compiled, save, fail } = await setupPending();

      await save();
      await pick(fixture, compiled, 1);
      await fail(0);
      await TestBed.inject(TranslationService).setLanguage('da');
      await settle(fixture);

      expect(alerts(compiled)[0].textContent).toContain('Kunne ikke gemme natten for Alex.');
    });
  });
});
