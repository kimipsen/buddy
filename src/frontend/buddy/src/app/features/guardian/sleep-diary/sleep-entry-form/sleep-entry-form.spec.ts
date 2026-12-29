import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { SleepDiaryService, SleepEntry } from '../../../../core/sleep-diary.service';
import { LateFailures } from '../../../../shared/late-failures/late-failures';
import { SleepEntryForm } from './sleep-entry-form';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 2; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

function entry(overrides: Partial<SleepEntry> = {}): SleepEntry {
  return {
    date: '2026-03-02',
    isWeekend: false,
    loggedBy: 'guardian-1',
    routineStartTime: '19:00',
    ritualStartTime: '19:30',
    ritualEndTime: '20:10',
    bedTime: '20:15',
    fellAsleepTime: '20:45',
    nightWakeUps: [{ startTime: '03:30', durationMinutes: 30 }],
    morningWakeTime: '06:30',
    isTired: true,
    naps: [],
    totalSleepMinutes: 555,
    remarks: 'Restless',
    ...overrides,
  };
}

describe('SleepEntryForm', () => {
  const twoWakeUps = entry({
    nightWakeUps: [
      { startTime: '03:30', durationMinutes: 30 },
      { startTime: '05:00', durationMinutes: 10 },
    ],
  });

  async function setup(
    options: { entry?: SleepEntry | null; service?: Partial<SleepDiaryService> } = {},
  ) {
    const service: Partial<SleepDiaryService> = {
      logEntry: vi.fn(async (_childId: string, date: string) => entry({ date })),
      clearEntry: vi.fn(async () => undefined),
      ...options.service,
    };

    await TestBed.configureTestingModule({
      imports: [SleepEntryForm],
      providers: [{ provide: SleepDiaryService, useValue: service }, LateFailures],
    }).compileComponents();

    const fixture = TestBed.createComponent(SleepEntryForm);
    fixture.componentRef.setInput('childId', 'child-1');
    fixture.componentRef.setInput('date', '2026-03-02');
    fixture.componentRef.setInput('entry', options.entry ?? null);

    const saved = vi.fn();
    const cleared = vi.fn();
    const dateChange = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.cleared.subscribe(cleared);
    fixture.componentInstance.dateChange.subscribe(dateChange);

    await settle(fixture);
    const compiled = fixture.nativeElement as HTMLElement;

    return { fixture, compiled, service, saved, cleared, dateChange };
  }

  function byLabel(compiled: HTMLElement, label: string): HTMLInputElement {
    const input = compiled.querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
    if (!input) {
      throw new Error(`No input labelled ${label}`);
    }
    return input;
  }

  function allByLabel(compiled: HTMLElement, label: string): HTMLInputElement[] {
    return Array.from(compiled.querySelectorAll<HTMLInputElement>(`[aria-label="${label}"]`));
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

  it('lays a blank night out in the order the night happens, without a clear button', async () => {
    const { compiled } = await setup();

    const labels = Array.from(compiled.querySelectorAll('p.font-medium')).map((p) =>
      p.textContent?.trim(),
    );
    expect(labels).toEqual([
      'Getting ready for bed',
      'Bedtime ritual',
      'Lies down to sleep',
      'Falls asleep',
      'Night wake-ups',
      'Daytime naps',
      'Wakes up in the morning',
      'Total time slept',
    ]);
    expect(button(compiled, 'Clear this night')).toBeUndefined();
    expect(compiled.querySelector('button[role="switch"]')?.getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('suggests a total from the times and saves it with the whole night', async () => {
    const { fixture, compiled, service, saved } = await setup();

    type(byLabel(compiled, 'Lies down to sleep'), '20:15');
    type(byLabel(compiled, 'Falls asleep'), '20:45');
    type(byLabel(compiled, 'Wakes up in the morning'), '06:30');
    button(compiled, '+ Add wake-up')!.click();
    await settle(fixture);
    type(byLabel(compiled, 'Woke up at'), '03:30');
    type(byLabel(compiled, 'Minutes'), '30');
    (compiled.querySelector('button[role="switch"]') as HTMLButtonElement).click();
    type(compiled.querySelector('textarea')!, ' Restless ');
    await settle(fixture);

    expect(byLabel(compiled, 'Hours slept').value).toBe('9');
    expect(byLabel(compiled, 'Minutes slept').value).toBe('15');
    expect(compiled.textContent).toContain('Suggested from the times above.');

    button(compiled, 'Save night')!.click();
    await settle(fixture);

    expect(service.logEntry).toHaveBeenCalledWith('child-1', '2026-03-02', {
      routineStartTime: null,
      ritualStartTime: null,
      ritualEndTime: null,
      bedTime: '20:15',
      fellAsleepTime: '20:45',
      nightWakeUps: [{ startTime: '03:30', durationMinutes: 30 }],
      morningWakeTime: '06:30',
      isTired: true,
      naps: [],
      totalSleepMinutes: 555,
      remarks: 'Restless',
    });
    expect(saved).toHaveBeenCalledWith({
      childId: 'child-1',
      value: expect.objectContaining({ date: '2026-03-02' }),
    });
    expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');
  });

  it('keeps a typed total over the suggestion and can switch back to it', async () => {
    const { fixture, compiled, service } = await setup();

    type(byLabel(compiled, 'Falls asleep'), '21:00');
    type(byLabel(compiled, 'Wakes up in the morning'), '07:00');
    await settle(fixture);
    type(byLabel(compiled, 'Hours slept'), '8');
    await settle(fixture);

    expect(compiled.textContent).not.toContain('Suggested from the times above.');
    const useSuggestion = button(compiled, 'Use suggestion (10 h 0 min)');
    expect(useSuggestion).toBeDefined();

    button(compiled, 'Save night')!.click();
    await settle(fixture);
    expect(vi.mocked(service.logEntry!).mock.calls[0][2].totalSleepMinutes).toBe(480);

    useSuggestion!.click();
    await settle(fixture);
    button(compiled, 'Save night')!.click();
    await settle(fixture);
    expect(vi.mocked(service.logEntry!).mock.calls[1][2].totalSleepMinutes).toBe(600);
  });

  it('fills the form from a logged entry and keeps its saved total', async () => {
    const { compiled } = await setup({ entry: entry() });

    expect(byLabel(compiled, 'Ritual starts').value).toBe('19:30');
    expect(byLabel(compiled, 'Ritual ends').value).toBe('20:10');
    expect(byLabel(compiled, 'Woke up at').value).toBe('03:30');
    expect(byLabel(compiled, 'Hours slept').value).toBe('9');
    expect(compiled.querySelector('textarea')!.value).toBe('Restless');
    expect(compiled.querySelector('button[role="switch"]')?.getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(compiled.textContent).not.toContain('Suggested from the times above.');
  });

  it('keeps typed numbers inside what the API accepts', async () => {
    const { fixture, compiled, service } = await setup();

    button(compiled, '+ Add wake-up')!.click();
    await settle(fixture);
    type(byLabel(compiled, 'Woke up at'), '03:30');
    type(byLabel(compiled, 'Minutes'), '0');
    type(byLabel(compiled, 'Hours slept'), '30');
    await settle(fixture);
    button(compiled, 'Save night')!.click();
    await settle(fixture);

    const request = vi.mocked(service.logEntry!).mock.calls[0][2];
    expect(request.nightWakeUps).toEqual([{ startTime: '03:30', durationMinutes: 1 }]);
    expect(request.totalSleepMinutes).toBe(24 * 60);
  });

  it('removes a wake-up row', async () => {
    const { fixture, compiled } = await setup({ entry: entry() });

    button(compiled, 'Remove')!.click();
    await settle(fixture);

    expect(compiled.querySelector('[aria-label="Woke up at"]')).toBeNull();
  });

  it('clears a logged night', async () => {
    const { fixture, compiled, service, cleared } = await setup({ entry: entry() });

    button(compiled, 'Clear this night')!.click();
    await settle(fixture);

    expect(service.clearEntry).toHaveBeenCalledWith('child-1', '2026-03-02');
    expect(cleared).toHaveBeenCalledWith({ childId: 'child-1', value: '2026-03-02' });
  });

  it('shows an error when saving fails', async () => {
    const { fixture, compiled, saved } = await setup({
      service: { logEntry: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });

    button(compiled, 'Save night')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to save this night.');
    expect(saved).not.toHaveBeenCalled();
  });

  it('emits a picked date', async () => {
    const { compiled, dateChange } = await setup();

    type(byLabel(compiled, 'Night of'), '2026-02-20');

    expect(dateChange).toHaveBeenCalledWith('2026-02-20');
  });

  it('adds a nap row with its own labels', async () => {
    const { fixture, compiled } = await setup();

    expect(button(compiled, '+ Add nap')).toBeDefined();
    button(compiled, '+ Add nap')!.click();
    await settle(fixture);

    expect(byLabel(compiled, 'Nap started at')).toBeDefined();
    expect(byLabel(compiled, 'Minutes').value).toBe('15');
  });

  it('shows no saved status or suggestion hint on a blank night', async () => {
    const { compiled } = await setup();

    expect(compiled.textContent).not.toContain('Suggested from the times above.');
    expect(compiled.querySelector('[role="status"]')).toBeNull();
  });

  it('offers the suggestion only after a total is typed that differs', async () => {
    const { fixture, compiled } = await setup();

    type(byLabel(compiled, 'Falls asleep'), '21:00');
    type(byLabel(compiled, 'Wakes up in the morning'), '07:00');
    await settle(fixture);
    expect(compiled.textContent).not.toContain('Use suggestion');

    type(byLabel(compiled, 'Hours slept'), '10');
    await settle(fixture);
    expect(byLabel(compiled, 'Hours slept').value).toBe('10');
    expect(byLabel(compiled, 'Minutes slept').value).toBe('0');
    expect(compiled.textContent).not.toContain('Use suggestion');

    type(byLabel(compiled, 'Hours slept'), '8');
    await settle(fixture);
    expect(button(compiled, 'Use suggestion (10 h 0 min)')).toBeDefined();
  });

  it('does not offer a suggestion when the times give none', async () => {
    const { fixture, compiled } = await setup();

    type(byLabel(compiled, 'Minutes slept'), '30');
    await settle(fixture);

    expect(compiled.textContent).not.toContain('Use suggestion');
  });

  it('hides Saved. once the date changes', async () => {
    const { fixture, compiled } = await setup();

    button(compiled, 'Save night')!.click();
    await settle(fixture);
    expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');

    fixture.componentRef.setInput('date', '2026-03-03');
    await settle(fixture);

    expect(compiled.querySelector('[role="status"]')).toBeNull();
  });

  it('hides Saved. once the child changes', async () => {
    const { fixture, compiled } = await setup();

    button(compiled, 'Save night')!.click();
    await settle(fixture);
    expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');

    fixture.componentRef.setInput('childId', 'child-2');
    await settle(fixture);

    expect(compiled.querySelector('[role="status"]')).toBeNull();
  });

  it('starts a new wake-up at 15 minutes with no start time', async () => {
    const { fixture, compiled, service } = await setup();

    button(compiled, '+ Add wake-up')!.click();
    await settle(fixture);
    expect(byLabel(compiled, 'Minutes').value).toBe('15');

    button(compiled, 'Save night')!.click();
    await settle(fixture);

    expect(vi.mocked(service.logEntry!).mock.calls[0][2].nightWakeUps).toEqual([]);
  });

  it('removes only the chosen wake-up', async () => {
    const { fixture, compiled, service } = await setup({ entry: twoWakeUps });
    expect(allByLabel(compiled, 'Woke up at')).toHaveLength(2);

    button(compiled, 'Remove')!.click();
    await settle(fixture);
    expect(allByLabel(compiled, 'Woke up at')).toHaveLength(1);

    button(compiled, 'Save night')!.click();
    await settle(fixture);
    expect(vi.mocked(service.logEntry!).mock.calls[0][2].nightWakeUps).toEqual([
      { startTime: '05:00', durationMinutes: 10 },
    ]);
  });

  it('edits one wake-up without touching the others', async () => {
    const { fixture, compiled, service } = await setup({ entry: twoWakeUps });

    type(allByLabel(compiled, 'Minutes')[1], '45');
    await settle(fixture);
    button(compiled, 'Save night')!.click();
    await settle(fixture);

    expect(vi.mocked(service.logEntry!).mock.calls[0][2].nightWakeUps).toEqual([
      { startTime: '03:30', durationMinutes: 30 },
      { startTime: '05:00', durationMinutes: 45 },
    ]);
  });

  it('keeps minutes up to 59 and combines hours and minutes', async () => {
    const { fixture, compiled, service } = await setup();

    type(byLabel(compiled, 'Minutes slept'), '30');
    await settle(fixture);
    expect(byLabel(compiled, 'Minutes slept').value).toBe('30');

    type(byLabel(compiled, 'Hours slept'), '8');
    await settle(fixture);
    type(byLabel(compiled, 'Minutes slept'), '15');
    await settle(fixture);
    button(compiled, 'Save night')!.click();
    await settle(fixture);

    expect(vi.mocked(service.logEntry!).mock.calls[0][2].totalSleepMinutes).toBe(495);
  });

  it('clears Saved. when the suggestion is used', async () => {
    const { fixture, compiled } = await setup();

    type(byLabel(compiled, 'Falls asleep'), '21:00');
    type(byLabel(compiled, 'Wakes up in the morning'), '07:00');
    await settle(fixture);
    type(byLabel(compiled, 'Hours slept'), '8');
    await settle(fixture);
    button(compiled, 'Save night')!.click();
    await settle(fixture);
    expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');

    button(compiled, 'Use suggestion (10 h 0 min)')!.click();
    await settle(fixture);

    expect(compiled.querySelector('[role="status"]')).toBeNull();
  });

  it('clears Saved. when a field is edited after saving', async () => {
    const { fixture, compiled } = await setup();

    button(compiled, 'Save night')!.click();
    await settle(fixture);
    expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');

    type(compiled.querySelector('textarea')!, 'Woke early');
    await settle(fixture);

    expect(compiled.querySelector('[role="status"]')).toBeNull();
  });

  it('shows an error when clearing fails', async () => {
    const { fixture, compiled, cleared } = await setup({
      entry: entry(),
      service: { clearEntry: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });

    button(compiled, 'Clear this night')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to clear this night.');
    expect(cleared).not.toHaveBeenCalled();
  });

  describe('the actions per child', () => {
    const saveError = 'Unable to save this night.';

    // One deferred logEntry per child, so a test finishes each child's request on its own.
    async function setupPerChild() {
      const pending = new Map<
        string,
        { resolve: (value: SleepEntry) => void; reject: (reason: unknown) => void }
      >();
      const logEntry = vi.fn<SleepDiaryService['logEntry']>(
        (childId) =>
          new Promise<SleepEntry>((resolve, reject) => {
            pending.set(childId, { resolve, reject });
          }),
      );
      const result = await setup({ service: { logEntry } });

      async function switchTo(childId: string) {
        result.fixture.componentRef.setInput('childId', childId);
        await settle(result.fixture);
      }

      async function save() {
        button(result.compiled, 'Save night')!.click();
        await settle(result.fixture);
      }

      async function fail(childId: string) {
        pending.get(childId)!.reject(new Error('boom'));
        await settle(result.fixture);
      }

      async function succeed(childId: string) {
        pending.get(childId)!.resolve(entry());
        await settle(result.fixture);
      }

      const saveButton = () => button(result.compiled, 'Save night')!;

      return { ...result, switchTo, save, fail, succeed, saveButton };
    }

    it('case 1: shows no error for the new child when the failure came before the switch', async () => {
      const { compiled, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('child-1');
      expect(compiled.textContent).toContain(saveError);

      await switchTo('child-2');

      expect(compiled.textContent).not.toContain(saveError);
    });

    it('case 2: shows no error for the new child when the first child’s save fails after the switch', async () => {
      const { compiled, switchTo, save, fail } = await setupPerChild();

      await save();
      await switchTo('child-2');
      await fail('child-1');

      expect(compiled.textContent).not.toContain(saveError);
    });

    it('case 3: keeps the first child’s error off the second child until it fails too, and shows it again on return', async () => {
      const { compiled, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('child-1');
      await switchTo('child-2');
      await save();
      expect(compiled.textContent).not.toContain(saveError);
      await fail('child-2');
      expect(compiled.textContent).toContain(saveError);

      await switchTo('child-1');
      expect(compiled.textContent).toContain(saveError);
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

      expect(compiled.querySelector('[role="status"]')).toBeNull();

      await switchTo('child-1');
      expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');
    });

    it('case 6: keeps Saved. for the child on screen when the other child’s save succeeds later', async () => {
      const { compiled, switchTo, save, succeed } = await setupPerChild();

      await save();
      await switchTo('child-2');
      await save();
      await succeed('child-2');
      expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');

      await succeed('child-1');
      expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');

      await switchTo('child-1');
      expect(compiled.querySelector('[role="status"]')?.textContent?.trim()).toBe('Saved.');
    });

    it('case 5: clears the error after a successful save for the same child', async () => {
      const { compiled, switchTo, save, fail, succeed } = await setupPerChild();

      await save();
      await fail('child-1');
      await switchTo('child-2');
      await switchTo('child-1');
      expect(compiled.textContent).toContain(saveError);

      await save();
      await succeed('child-1');

      expect(compiled.textContent).not.toContain(saveError);
    });
  });

  describe('a failure the form no longer shows (late failures)', () => {
    // Every request stays pending until the test settles it.
    async function setupLate() {
      const logs: { reject: (reason: unknown) => void; resolve: (v: SleepEntry) => void }[] = [];
      const clears: { reject: (reason: unknown) => void; resolve: () => void }[] = [];
      const result = await setup({
        entry: entry(),
        service: {
          logEntry: vi.fn<SleepDiaryService['logEntry']>(
            () => new Promise<SleepEntry>((resolve, reject) => logs.push({ resolve, reject })),
          ),
          clearEntry: vi.fn<SleepDiaryService['clearEntry']>(
            () => new Promise<void>((resolve, reject) => clears.push({ resolve, reject })),
          ),
        },
      });
      const lateFailures = TestBed.inject(LateFailures);

      async function click(label: string) {
        button(result.compiled, label)!.click();
        await settle(result.fixture);
      }
      async function switchTo(childId: string) {
        result.fixture.componentRef.setInput('childId', childId);
        await settle(result.fixture);
      }

      return { ...result, logs, clears, lateFailures, click, switchTo };
    }

    it('reports a save that fails after a switch, and shows nothing in the new child’s form', async () => {
      const { fixture, compiled, logs, lateFailures, click, switchTo } = await setupLate();

      await click('Save night');
      await switchTo('child-2');
      logs[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([
        { childId: 'child-1', messageKey: 'sleepDiary.form.lateSaveError' },
      ]);
      expect(compiled.textContent).not.toContain('Unable to save this night.');
    });

    it('reports a clear that fails after a switch', async () => {
      const { fixture, clears, lateFailures, click, switchTo } = await setupLate();

      await click('Clear this night');
      await switchTo('child-2');
      clears[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([
        { childId: 'child-1', messageKey: 'sleepDiary.form.lateClearError' },
      ]);
    });

    it('A -> B -> A: the form shows its own error, and the one late report stays', async () => {
      const { fixture, compiled, logs, lateFailures, click, switchTo } = await setupLate();

      await click('Save night');
      await switchTo('child-2');
      await switchTo('child-1');
      logs[0].reject(new Error('500'));
      await settle(fixture);

      // Per-child state: A's own action holds the error, so nothing needs an instance check here.
      expect(compiled.textContent).toContain('Unable to save this night.');
      expect(lateFailures.entries()).toEqual([]);
    });

    it('reports nothing when the child stays selected, and shows the in-form error', async () => {
      const { fixture, compiled, logs, lateFailures, click } = await setupLate();

      await click('Save night');
      logs[0].reject(new Error('500'));
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
      expect(compiled.textContent).toContain('Unable to save this night.');
    });

    it('reports nothing for a save that succeeds after a switch', async () => {
      const { fixture, logs, lateFailures, click, switchTo } = await setupLate();

      await click('Save night');
      await switchTo('child-2');
      logs[0].resolve(entry());
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
    });

    it('reports nothing for a clear that succeeds after a switch', async () => {
      const { fixture, clears, lateFailures, click, switchTo } = await setupLate();

      await click('Clear this night');
      await switchTo('child-2');
      clears[0].resolve();
      await settle(fixture);

      expect(lateFailures.entries()).toEqual([]);
    });

    it('throws without a LateFailures provider', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SleepEntryForm],
        providers: [{ provide: SleepDiaryService, useValue: {} }],
      }).compileComponents();

      expect(() => TestBed.createComponent(SleepEntryForm)).toThrow();
    });
  });
});
