import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AssignableMember,
  CalendarSummary,
  CalendarsService,
} from '../../../../core/calendars.service';
import { toIsoDate, todayIsoDate } from '../../../../core/date-utils';
import { ChildSummary, GuardiansService } from '../../../../core/guardians.service';
import { TaskLibraryService, TaskTemplate } from '../../../../core/task-library.service';
import { UsersService } from '../../../../core/users.service';
import { GuardianCalendarNew } from './new-item';

describe('GuardianCalendarNew', () => {
  const today = todayIsoDate();

  // Only the "View modes" tests below fix the system clock (via vi.useFakeTimers/setSystemTime) to
  // get a deterministic day-of-week for Work week/Month grid math -- reset it unconditionally so a
  // later, unrelated test never inherits a mocked "now".
  afterEach(() => {
    vi.useRealTimers();
  });

  // Mirrors agenda.ts's own local-date arithmetic (parseIsoDate + toIsoDate) so expectations don't
  // depend on the host machine's time zone -- both this helper and the component read local Date
  // components only, never a UTC-parsed "YYYY-MM-DD".
  function addDays(isoDate: string, days: number): string {
    const [year, month, day] = isoDate.split('-').map(Number);
    return toIsoDate(new Date(year, month - 1, day + days));
  }

  function calendarSummary(overrides: Partial<CalendarSummary> = {}): CalendarSummary {
    return { id: 'cal-1', name: 'Home', icon: '🏠', role: 'Owner', ...overrides };
  }

  function taskTemplate(overrides: Partial<TaskTemplate> = {}): TaskTemplate {
    return {
      id: 'template-1',
      name: 'Morning routine',
      icon: '🌅',
      color: '#0ea5e9',
      subtasks: [],
      totalDurationMinutes: 15,
      isArchived: false,
      archivedAt: null,
      createdBy: 'guardian-1',
      lastModifiedBy: 'guardian-1',
      kind: 'Routine',
      eveningBeforeFrom: null,
      suggestions: [],
      ...overrides,
    };
  }

  function childSummary(overrides: Partial<ChildSummary> = {}): ChildSummary {
    return {
      showVisualTimers: true,
      homeworkChunks: { focusMinutes: 15, breakMinutes: 5 },
      timerPreferences: {
        shape: 'Disc',
        size: 'Large',
        color: 'Routine',
        showMinutes: true,
        chime: true,
        chimeSound: 'Bell',
        chimeOnHome: false,
      },
      allowChime: true,
      id: 'child-1',
      name: { givenName: 'Sam', familyName: 'Kid' },
      guardianLinkId: 'link-1',
      kind: 'Parent',
      language: 'en',
      timeZoneId: 'UTC',
      ...overrides,
    };
  }

  interface Stubs {
    users?: Partial<UsersService>;
    calendars?: Partial<CalendarsService>;
    guardians?: Partial<GuardiansService>;
    taskLibrary?: Partial<TaskLibraryService>;
    templates?: TaskTemplate[];
    // Navigated to before the component is created, so it starts from these query params.
    url?: string;
  }

  async function setup(stubs: Stubs = {}) {
    const usersStub: Partial<UsersService> = {
      timeZoneId: signal('UTC').asReadonly(),
      ...stubs.users,
    };
    const calendarsStub: Partial<CalendarsService> = {
      listMyCalendars: vi.fn(async () => [calendarSummary()]),
      listOccurrencesInRange: vi.fn(async () => []),
      listAssignableMembers: vi.fn(async () => []),
      setTaskCompletion: vi.fn(async () => ({
        itemId: 'item-1',
        occurrenceDate: today,
        isCompleted: true,
      })),
      deleteItem: vi.fn(async () => undefined),
      setOccurrenceSkip: vi.fn(async () => ({
        itemId: 'item-1',
        occurrenceDate: today,
        isSkipped: true,
      })),
      updateItemDetails: vi.fn(async () => ({}) as never),
      rescheduleItem: vi.fn(async () => ({}) as never),
      updateItemAlarms: vi.fn(async () => ({}) as never),
      createItem: vi.fn(async () => ({}) as never),
      scheduleTaskFromTemplate: vi.fn(async () => ({}) as never),
      ...stubs.calendars,
    };
    const guardiansStub: Partial<GuardiansService> = {
      listMyChildren: vi.fn(async () => [childSummary()]),
      ...stubs.guardians,
    };
    const taskLibraryStub: Partial<TaskLibraryService> = {
      // A plain signal preloaded with the fixture list, rather than relying on listTaskTemplates'
      // async resolution timing -- taskTemplates() reads straight off this signal, same as the
      // real service's own `templates` contract (see TaskLibraryService).
      templates: signal(stubs.templates ?? []).asReadonly(),
      listTaskTemplates: vi.fn(async () => stubs.templates ?? []),
      // Component effects call this whenever the selected assignee isn't one of the guardian's
      // children -- stubbed as a no-op since `templates` above is a static fixture, not real
      // mutable service state.
      clearTemplates: vi.fn(),
      ...stubs.taskLibrary,
    };

    await TestBed.configureTestingModule({
      imports: [GuardianCalendarNew],
      providers: [
        provideRouter([]),
        { provide: UsersService, useValue: usersStub },
        { provide: CalendarsService, useValue: calendarsStub },
        { provide: GuardiansService, useValue: guardiansStub },
        { provide: TaskLibraryService, useValue: taskLibraryStub },
      ],
    }).compileComponents();

    // Save and Cancel navigate to a route this spec doesn't register.
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    if (stubs.url) {
      await TestBed.inject(Router).navigateByUrl(stubs.url);
    }

    const fixture = TestBed.createComponent(GuardianCalendarNew);

    return {
      fixture,
      calendars: calendarsStub,
      guardians: guardiansStub,
      taskLibrary: taskLibraryStub,
    };
  }

  // loadWeek chains a Promise.all, and a successful load can itself trigger the newCalendarId
  // effect (auto-picking the first eligible calendar), which fires a second async call
  // (loadAssignableMembers) before the DOM reflects its result -- a single detectChanges()/flush
  // isn't reliably enough, so flush the macrotask queue a handful of times (per docs/testing.md).
  async function settle(fixture: { detectChanges: () => void }): Promise<void> {
    for (let i = 0; i < 5; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    fixture.detectChanges();
  }

  function setInputValue(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  // For a plain string-bound select ([value]="x.id"), the rendered option.value equals the bound
  // string directly.
  function selectValue(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event('change'));
  }

  // For an [ngValue]-bound select (numbers/null), Angular encodes option.value internally -- read
  // the real rendered value back off the option at the given index rather than guessing the
  // encoding (same approach as manage-groups.spec.ts).
  function selectByIndex(select: HTMLSelectElement, index: number): void {
    const options = select.querySelectorAll('option');
    select.value = options[index].value;
    select.dispatchEvent(new Event('change'));
  }

  function findButtonByText(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(compiled.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === text,
    );
  }

  // app-toggle replaced every native `<input type="checkbox">` in this screen (calendar-visibility
  // filters, task/subtask completion, the "all day" flags) with a `<button role="switch"
  // aria-checked>` -- clicking it toggles, and checked state reads off aria-checked rather than
  // `.checked`. Scoped lookups pass `root` narrower than the whole compiled element (e.g. a single
  // run's subtask list) the same way the old `input[type="checkbox"]` selector was scoped.
  function findToggle(root: ParentNode, ariaLabel?: string): HTMLButtonElement {
    const toggles = Array.from(root.querySelectorAll<HTMLButtonElement>('button[role="switch"]'));
    return (
      ariaLabel
        ? toggles.find((toggle) => toggle.getAttribute('aria-label') === ariaLabel)
        : toggles[0]
    )!;
  }

  function toggleIsChecked(toggle: HTMLButtonElement): boolean {
    return toggle.getAttribute('aria-checked') === 'true';
  }

  // The create form and an open edit form can both be present at once (they aren't mutually
  // exclusive), so `form` alone isn't a reliable index -- anchor on the create form's own title
  // input instead.
  function createForm(compiled: HTMLElement): HTMLFormElement {
    return compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!.closest('form')!;
  }

  // Fixes "today" for the component, e.g. freezeToday(2026, 10, 13) is Friday 13 November 2026.
  // The top-level afterEach restores real timers.
  function freezeToday(year: number, monthIndex: number, day: number): void {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(year, monthIndex, day));
  }

  // Fires a template binding's handler with a value the child control can't produce on its own
  // (a native date input never holds '   '; a TaskPicker never emits a padded id), or reaches a
  // handler behind a disabled control. Goes through the component's own `(event)` binding, so
  // nothing protected is read (TS-002).
  function emit(
    fixture: ComponentFixture<unknown>,
    host: Element,
    eventName: string,
    value?: unknown,
  ): void {
    fixture.debugElement
      .query((debugElement) => debugElement.nativeElement === host)!
      .triggerEventHandler(eventName, value);
  }

  // The `app-date-select` around the date input with this aria-label, e.g. 'Start date'.
  function dateHost(scope: ParentNode, label: string): Element {
    return scope.querySelector(`input[aria-label="${label}"]`)!.closest('app-date-select')!;
  }

  // A promise the test settles itself, to hold a request in flight.
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  // Task, then From template: the steps every template test repeats.
  async function chooseTemplateSource(fixture: ComponentFixture<unknown>): Promise<void> {
    findButtonByText(fixture.nativeElement as HTMLElement, 'Task')!.click();
    await settle(fixture);
    findButtonByText(fixture.nativeElement as HTMLElement, 'From template')!.click();
    await settle(fixture);
  }

  // Focuses the task picker and clicks the option that reads `name`.
  async function pickTemplate(fixture: ComponentFixture<unknown>, name: string): Promise<void> {
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLInputElement>('app-task-picker input')!
      .dispatchEvent(new Event('focus'));
    await settle(fixture);
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        'app-task-picker ul li button',
      ),
    )
      .find((button) => button.textContent?.includes(name))!
      .click();
    await settle(fixture);
  }

  describe('create form', () => {
    const ADD = 'Save';
    const paddedTemplate = taskTemplate({
      id: 'template-1',
      name: '  Morning routine  ',
      icon: '  🌅  ',
      color: '  #0ea5e9  ',
    });

    const page = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
    const form = (fixture: ComponentFixture<unknown>) => createForm(page(fixture));
    const field = (fixture: ComponentFixture<unknown>, label: string) =>
      form(fixture).querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    const titleInput = (fixture: ComponentFixture<unknown>) =>
      page(fixture).querySelector<HTMLInputElement>('input[name="itemTitle"]')!;
    const addDisabled = (fixture: ComponentFixture<unknown>) =>
      findButtonByText(page(fixture), ADD)!.disabled;

    async function click(fixture: ComponentFixture<unknown>, text: string): Promise<void> {
      findButtonByText(page(fixture), text)!.click();
      await settle(fixture);
    }

    async function typeTitle(fixture: ComponentFixture<unknown>, title: string): Promise<void> {
      setInputValue(titleInput(fixture), title);
      await settle(fixture);
    }

    async function submit(fixture: ComponentFixture<unknown>): Promise<void> {
      form(fixture).dispatchEvent(new Event('submit'));
      await settle(fixture);
    }

    async function addAnother(fixture: ComponentFixture<unknown>): Promise<void> {
      await click(fixture, 'Save and add another');
    }

    async function chooseRepeatByIndex(
      fixture: ComponentFixture<unknown>,
      index: number,
    ): Promise<void> {
      selectByIndex(
        page(fixture).querySelector<HTMLSelectElement>('select[name="itemRepeat"]')!,
        index, // none(0), daily(1), weekly(2), monthly(3)
      );
      await settle(fixture);
    }

    const pressedWeekdays = (fixture: ComponentFixture<unknown>) =>
      Array.from(
        page(fixture).querySelectorAll<HTMLButtonElement>('[role="group"] button[aria-pressed]'),
      )
        .filter((button) => !button.closest('app-alarm-picker'))
        .filter((button) => button.getAttribute('aria-pressed') === 'true')
        .map((button) => button.getAttribute('aria-label'));

    const alarmChipLabels = (fixture: ComponentFixture<unknown>) =>
      Array.from(page(fixture).querySelectorAll('app-alarm-picker button[aria-pressed]')).map(
        (button) => button.textContent?.trim(),
      );

    // T3.3: a blank (cleared, or only spaces) required date keeps Add disabled.
    describe('required dates', () => {
      const cases: {
        kind: 'Event' | 'Task';
        change: string;
        label?: string;
        value?: string;
        enabled: boolean;
      }[] = [
        { kind: 'Event', change: 'none', enabled: true },
        {
          kind: 'Event',
          change: 'Start date cleared',
          label: 'Start date',
          value: '',
          enabled: false,
        },
        { kind: 'Event', change: 'End date cleared', label: 'End date', value: '', enabled: false },
        {
          kind: 'Event',
          change: "Start date emitted as '   '",
          label: 'Start date',
          value: '   ',
          enabled: false,
        },
        {
          kind: 'Event',
          change: "End date emitted as '   '",
          label: 'End date',
          value: '   ',
          enabled: false,
        },
        { kind: 'Task', change: 'none', enabled: true },
        { kind: 'Task', change: 'Due date cleared', label: 'Due date', value: '', enabled: false },
        {
          kind: 'Task',
          change: "Due date emitted as '   '",
          label: 'Due date',
          value: '   ',
          enabled: false,
        },
      ];

      it.each(cases)('$kind, $change: Add enabled is $enabled', async (row) => {
        const { fixture } = await setup();
        await settle(fixture);

        if (row.kind === 'Task') {
          await click(fixture, 'Task');
        }
        await typeTitle(fixture, 'Piano lesson');

        if (row.label !== undefined) {
          if (row.value === '') {
            setInputValue(field(fixture, row.label), '');
          } else {
            emit(fixture, dateHost(form(fixture), row.label), 'valueChange', row.value);
          }
          await settle(fixture);
        }

        expect(addDisabled(fixture)).toBe(!row.enabled);
      });
    });

    it('keeps Add disabled for a title of only spaces', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      await typeTitle(fixture, '   ');

      expect(addDisabled(fixture)).toBe(true);
    });

    it('keeps Add disabled when the picked template has a blank colour', async () => {
      const { fixture } = await setup({ templates: [taskTemplate({ color: '   ' })] });
      await settle(fixture);

      await chooseTemplateSource(fixture);
      await pickTemplate(fixture, 'Morning routine');

      expect(titleInput(fixture).value).toBe('Morning routine');
      expect(addDisabled(fixture)).toBe(true);
    });

    it('creates an event, not a template task, after switching back from template mode', async () => {
      const { fixture, calendars } = await setup({ templates: [taskTemplate()] });
      await settle(fixture);

      await chooseTemplateSource(fixture);
      await click(fixture, 'Event');
      await typeTitle(fixture, 'Piano lesson');
      expect(addDisabled(fixture)).toBe(false);

      await submit(fixture);

      expect(calendars.scheduleTaskFromTemplate).not.toHaveBeenCalled();
      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({
          title: 'Piano lesson',
          schedule: expect.objectContaining({ kind: 0 }),
        }),
      );
    });

    it('disables Add in template mode when the due date is blank or the template id is blank', async () => {
      const { fixture } = await setup({ templates: [taskTemplate()] });
      await settle(fixture);

      await chooseTemplateSource(fixture);
      await pickTemplate(fixture, 'Morning routine');
      expect(addDisabled(fixture)).toBe(false);

      setInputValue(field(fixture, 'Due date'), '');
      await settle(fixture);
      expect(addDisabled(fixture)).toBe(true);

      setInputValue(field(fixture, 'Due date'), today);
      await settle(fixture);
      expect(addDisabled(fixture)).toBe(false);

      emit(fixture, dateHost(form(fixture), 'Due date'), 'valueChange', '   ');
      await settle(fixture);
      expect(addDisabled(fixture)).toBe(true);

      emit(fixture, dateHost(form(fixture), 'Due date'), 'valueChange', today);
      await settle(fixture);
      expect(addDisabled(fixture)).toBe(false);

      emit(fixture, page(fixture).querySelector('app-task-picker')!, 'templateIdChange', '   ');
      await settle(fixture);
      expect(addDisabled(fixture)).toBe(true);
    });

    it('creates nothing when the form is submitted without a title', async () => {
      const { fixture, calendars } = await setup({ templates: [taskTemplate()] });
      await settle(fixture);

      await submit(fixture);

      expect(calendars.createItem).not.toHaveBeenCalled();
      expect(calendars.scheduleTaskFromTemplate).not.toHaveBeenCalled();
    });

    it('trims the title, icon and colour of a template task', async () => {
      const { fixture, calendars } = await setup({ templates: [paddedTemplate] });
      await settle(fixture);

      await chooseTemplateSource(fixture);
      await pickTemplate(fixture, 'Morning routine');
      await submit(fixture);

      expect(calendars.scheduleTaskFromTemplate).toHaveBeenCalledWith('cal-1', {
        taskTemplateId: 'template-1',
        startDate: today,
        startTime: '09:00:00',
        recurrence: null,
        assignedTo: null,
        title: 'Morning routine',
        icon: '🌅',
        color: '#0ea5e9',
        alarms: [],
      });
    });

    it('creates an all-day event with a trimmed icon and an exclusive end date', async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);

      await typeTitle(fixture, 'Piano camp');
      setInputValue(
        page(fixture).querySelector<HTMLInputElement>('input[name="itemIcon"]')!,
        '  🎹  ',
      );
      findToggle(form(fixture)).click(); // all day on
      await settle(fixture);
      setInputValue(field(fixture, 'Start date'), addDays(today, 7));
      await settle(fixture);
      setInputValue(field(fixture, 'End date'), addDays(today, 8));
      await settle(fixture);
      await submit(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith('cal-1', {
        title: 'Piano camp',
        icon: '🎹',
        color: '#f43f5e',
        schedule: {
          kind: 0,
          startsAt: { date: addDays(today, 7), time: '00:00:00' },
          endsAt: { date: addDays(today, 9), time: '00:00:00' },
          isAllDay: true,
        },
        recurrence: null,
        alarms: [],
      });
    });

    it('keeps the trimmed template icon and colour after switching back to Manual', async () => {
      const { fixture, calendars } = await setup({ templates: [paddedTemplate] });
      await settle(fixture);

      await chooseTemplateSource(fixture);
      await pickTemplate(fixture, 'Morning routine');
      await click(fixture, 'Manual');
      await submit(fixture);

      expect(calendars.scheduleTaskFromTemplate).not.toHaveBeenCalled();
      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({ title: 'Morning routine', icon: '🌅', color: '#0ea5e9' }),
      );
    });

    it('trims a padded end date of the repeat', async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);

      await typeTitle(fixture, 'Trash day');
      await chooseRepeatByIndex(fixture, 2);
      emit(fixture, dateHost(form(fixture), 'Until (optional)'), 'valueChange', '  2026-12-01  ');
      await settle(fixture);
      await submit(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({
          recurrence: {
            frequency: 'Weekly',
            intervalCount: 1,
            until: '2026-12-01',
            weekdays: null,
          },
        }),
      );
    });

    describe('after a successful create', () => {
      it('puts an event form back to its defaults', async () => {
        const { fixture, calendars } = await setup();
        await settle(fixture);

        await typeTitle(fixture, 'Piano camp');
        setInputValue(
          page(fixture).querySelector<HTMLInputElement>('input[name="itemIcon"]')!,
          '🎹',
        );
        page(fixture)
          .querySelector<HTMLButtonElement>('app-color-swatch-picker button[aria-label="#10b981"]')!
          .click();
        await settle(fixture);
        setInputValue(field(fixture, 'Start time'), '10:30');
        await settle(fixture);
        setInputValue(field(fixture, 'Start date'), addDays(today, 1));
        await settle(fixture);
        setInputValue(field(fixture, 'End date'), addDays(today, 2));
        await settle(fixture);
        setInputValue(field(fixture, 'End time'), '12:00');
        await settle(fixture);
        await chooseRepeatByIndex(fixture, 2);
        setInputValue(field(fixture, 'Every'), '3');
        await settle(fixture);
        setInputValue(field(fixture, 'Until (optional)'), addDays(today, 30));
        await settle(fixture);
        form(fixture)
          .querySelector<HTMLButtonElement>('app-alarm-picker button[aria-pressed]')!
          .click(); // an alarm chip
        await settle(fixture);
        findToggle(form(fixture)).click(); // all day on
        await settle(fixture);

        await addAnother(fixture);
        expect(calendars.createItem).toHaveBeenCalledTimes(1);

        expect(page(fixture).querySelector<HTMLInputElement>('input[name="itemIcon"]')!.value).toBe(
          '',
        );
        expect(titleInput(fixture).value).toBe('');
        expect(
          page(fixture)
            .querySelector('app-color-swatch-picker button[aria-label="#f43f5e"]')!
            .getAttribute('aria-checked'),
        ).toBe('true');
        expect(toggleIsChecked(findToggle(form(fixture)))).toBe(false);
        expect(field(fixture, 'Start date').value).toBe(addDays(today, 1));
        expect(field(fixture, 'End date').value).toBe(addDays(today, 1));
        expect(field(fixture, 'Start time').value).toBe('09:00');
        expect(field(fixture, 'End time').value).toBe('10:00');
        expect(
          page(fixture).querySelector<HTMLSelectElement>('select[name="itemRepeat"]')!
            .selectedIndex,
        ).toBe(0);
        expect(
          Array.from(
            form(fixture).querySelectorAll<HTMLButtonElement>(
              'app-alarm-picker button[aria-pressed]',
            ),
          ).filter((chip) => chip.getAttribute('aria-pressed') === 'true'),
        ).toHaveLength(0);

        await typeTitle(fixture, 'Second');
        await chooseRepeatByIndex(fixture, 2);
        await submit(fixture);

        expect(calendars.createItem).toHaveBeenLastCalledWith(
          'cal-1',
          expect.objectContaining({
            title: 'Second',
            icon: null,
            color: '#f43f5e',
            alarms: [],
            recurrence: { frequency: 'Weekly', intervalCount: 1, until: null, weekdays: null },
          }),
        );
      });

      it('puts a task form back to its defaults', async () => {
        const members: AssignableMember[] = [
          { userId: 'child-1', givenName: 'Sam', familyName: 'Kid' },
        ];
        const { fixture, calendars } = await setup({
          templates: [taskTemplate()],
          calendars: { listAssignableMembers: vi.fn(async () => members) },
        });
        await settle(fixture);

        await click(fixture, 'Task');
        selectValue(
          page(fixture).querySelector<HTMLSelectElement>('select[name="itemAssignee"]')!,
          'child-1',
        );
        await settle(fixture);
        await click(fixture, 'From template');
        await pickTemplate(fixture, 'Morning routine');
        setInputValue(field(fixture, 'Due date'), addDays(today, 1));
        await settle(fixture);
        setInputValue(field(fixture, 'Due time'), '07:30');
        await settle(fixture);
        await addAnother(fixture);

        expect(calendars.scheduleTaskFromTemplate).toHaveBeenCalledWith(
          'cal-1',
          expect.objectContaining({
            startDate: addDays(today, 1),
            startTime: '07:30:00',
            assignedTo: 'child-1',
          }),
        );
        expect(field(fixture, 'Due date').value).toBe(addDays(today, 1));
        expect(field(fixture, 'Due time').value).toBe('09:00');
        expect(page(fixture).querySelector('app-task-picker')).toBeNull();

        // Back in manual mode, with nobody assigned.
        await typeTitle(fixture, 'Second task');
        await submit(fixture);
        expect(calendars.createItem).toHaveBeenCalledTimes(1);
        expect(calendars.createItem).toHaveBeenLastCalledWith(
          'cal-1',
          expect.objectContaining({
            title: 'Second task',
            schedule: expect.objectContaining({
              dueDate: { date: addDays(today, 1), time: '09:00:00' },
              assignedTo: null,
            }),
          }),
        );

        // No template is picked any more.
        await typeTitle(fixture, 'Third task');
        await click(fixture, 'From template');
        expect(addDisabled(fixture)).toBe(true);
      });
    });

    it('shows the due time and the timed alarm presets after switching to a template', async () => {
      const { fixture } = await setup({ templates: [taskTemplate()] });
      await settle(fixture);

      await click(fixture, 'Task');
      findToggle(form(fixture)).click(); // all day on
      await settle(fixture);
      expect(page(fixture).querySelector('input[aria-label="Due time"]')).toBeNull();
      await click(fixture, 'From template');

      expect(field(fixture, 'Due time').value).toBe('09:00');
      expect(alarmChipLabels(fixture)).toEqual([
        'At start',
        '5 minutes before',
        '15 minutes before',
        '30 minutes before',
        '1 hour before',
        '2 hours before',
        '1 day before',
      ]);
    });

    it('forgets the picked template when going Manual and back to From template', async () => {
      const { fixture } = await setup({ templates: [taskTemplate()] });
      await settle(fixture);

      await chooseTemplateSource(fixture);
      await pickTemplate(fixture, 'Morning routine');
      expect(
        page(fixture).querySelector<HTMLInputElement>('app-task-picker input')!.value,
      ).toContain('Morning routine');
      await click(fixture, 'Manual');
      await click(fixture, 'From template');

      expect(page(fixture).querySelector<HTMLInputElement>('app-task-picker input')!.value).toBe(
        '',
      );
      expect(addDisabled(fixture)).toBe(true);
    });

    it('offers only active templates and fills in the one picked from several', async () => {
      const { fixture } = await setup({
        templates: [
          taskTemplate({ id: 'template-1', name: 'Morning routine' }),
          taskTemplate({ id: 'template-2', name: 'Evening routine', icon: '🌙', color: '#6366f1' }),
          taskTemplate({ id: 'template-3', name: 'Old routine', isArchived: true }),
        ],
      });
      await settle(fixture);

      await chooseTemplateSource(fixture);
      page(fixture)
        .querySelector<HTMLInputElement>('app-task-picker input')!
        .dispatchEvent(new Event('focus'));
      await settle(fixture);
      const options = Array.from(
        page(fixture).querySelectorAll('app-task-picker ul li button'),
      ).map((button) => button.textContent);
      expect(options).toHaveLength(3); // No template, Morning routine, Evening routine
      expect(options.join(' ')).toContain('Morning routine');
      expect(options.join(' ')).toContain('Evening routine');
      expect(options.join(' ')).not.toContain('Old routine');

      await pickTemplate(fixture, 'Evening routine');

      expect(titleInput(fixture).value).toBe('Evening routine');
      expect(page(fixture).querySelector<HTMLInputElement>('input[name="itemIcon"]')!.value).toBe(
        '🌙',
      );
      expect(
        page(fixture)
          .querySelector('app-color-swatch-picker button[aria-label="#6366f1"]')!
          .getAttribute('aria-checked'),
      ).toBe('true');
    });

    it('keeps the picked template when Enter is pressed on the closed template picker', async () => {
      const { fixture } = await setup({
        templates: [
          taskTemplate({ id: 'template-1', name: 'Morning routine' }),
          taskTemplate({ id: 'template-2', name: 'Evening routine', icon: '🌙', color: '#6366f1' }),
        ],
      });
      await settle(fixture);
      await chooseTemplateSource(fixture);
      await pickTemplate(fixture, 'Evening routine');

      const input = page(fixture).querySelector<HTMLInputElement>('app-task-picker input')!;
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(fixture);

      expect(titleInput(fixture).value).toBe('Evening routine');
      expect(input.value).toBe('🌙 Evening routine');
    });

    it('does not submit the new item when Enter picks a routine in the open template picker', async () => {
      const { fixture, calendars } = await setup({
        templates: [taskTemplate({ id: 'template-1', name: 'Morning routine' })],
      });
      await settle(fixture);
      await chooseTemplateSource(fixture);

      const input = page(fixture).querySelector<HTMLInputElement>('app-task-picker input')!;
      input.dispatchEvent(new Event('focus'));
      await settle(fixture);
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      input.dispatchEvent(enter);
      await settle(fixture);

      // jsdom runs no implicit form submission, so the cancelled default is what proves the fix.
      expect(enter.defaultPrevented).toBe(true);
      expect(calendars.scheduleTaskFromTemplate).not.toHaveBeenCalled();
      expect(form(fixture)).not.toBeNull();
    });

    it('leaves the default action of Enter alone on the closed template picker', async () => {
      const { fixture } = await setup({
        templates: [taskTemplate({ id: 'template-1', name: 'Morning routine' })],
      });
      await settle(fixture);
      await chooseTemplateSource(fixture);

      const input = page(fixture).querySelector<HTMLInputElement>('app-task-picker input')!;
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      input.dispatchEvent(enter);
      await settle(fixture);

      expect(enter.defaultPrevented).toBe(false);
    });

    it('labels the due time of a manual task "Due time"', async () => {
      const { fixture } = await setup({ templates: [taskTemplate()] });
      await settle(fixture);

      await click(fixture, 'Task');

      const labels = Array.from(form(fixture).querySelectorAll('span')).map((span) =>
        span.textContent?.trim(),
      );
      expect(labels).toContain('Due time');
      expect(labels).not.toContain('Leave by');
      expect(field(fixture, 'Due time')).not.toBeNull();
    });

    it('seeds the weekday toggles from the start date of an event and the due date of a task', async () => {
      freezeToday(2026, 10, 13); // Friday
      const { fixture } = await setup();
      await settle(fixture);

      await typeTitle(fixture, 'Trash day');
      setInputValue(field(fixture, 'Start date'), '2026-11-16'); // Monday
      await settle(fixture);
      await chooseRepeatByIndex(fixture, 2);
      expect(pressedWeekdays(fixture)).toEqual(['Monday']);

      await click(fixture, 'Task');
      expect(pressedWeekdays(fixture)).toEqual(['Friday']);
    });

    it('starts the end time an hour after the start time on the chosen start date', async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);

      await typeTitle(fixture, 'Piano lesson');
      setInputValue(field(fixture, 'Start time'), '10:30');
      await settle(fixture);
      setInputValue(field(fixture, 'Start date'), addDays(today, 2));
      await settle(fixture);
      await submit(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({
          schedule: {
            kind: 0,
            startsAt: { date: addDays(today, 2), time: '10:30:00' },
            endsAt: { date: addDays(today, 2), time: '11:30:00' },
            isAllDay: false,
          },
        }),
      );
    });
  });

  describe('weekday toggles', () => {
    // The alarm chips are aria-pressed buttons in a group too.
    const weekdayButtons = (compiled: HTMLElement) =>
      Array.from(
        compiled.querySelectorAll<HTMLButtonElement>('[role="group"] button[aria-pressed]'),
      ).filter((button) => !button.closest('app-alarm-picker'));

    async function chooseRepeat(
      fixture: Awaited<ReturnType<typeof setup>>['fixture'],
      index: number,
    ) {
      const compiled = fixture.nativeElement as HTMLElement;
      setInputValue(
        compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
        'School bag',
      );
      await settle(fixture);
      selectByIndex(
        (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
          'select[name="itemRepeat"]',
        )!,
        index, // none(0), daily(1), weekly(2), monthly(3)
      );
      await settle(fixture);
    }

    it('shows every weekday switched on, Monday first, for a daily rule', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      await chooseRepeat(fixture, 1);
      let buttons = weekdayButtons(fixture.nativeElement as HTMLElement);
      expect(buttons.map((b) => b.textContent?.trim())).toEqual([
        'Mon',
        'Tue',
        'Wed',
        'Thu',
        'Fri',
        'Sat',
        'Sun',
      ]);
      expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ]);
      expect(buttons.every((b) => b.getAttribute('aria-pressed') === 'true')).toBe(true);

      await chooseRepeat(fixture, 3);
      buttons = weekdayButtons(fixture.nativeElement as HTMLElement);
      expect(buttons).toHaveLength(0);
    });

    // The form's start date defaults to today. Monday-first index of today's weekday:
    const todayIndex = (new Date().getDay() + 6) % 7;

    it("switches on only the start date's weekday for a weekly rule and sends no filter", async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);
      await chooseRepeat(fixture, 2);

      const pressed = weekdayButtons(fixture.nativeElement as HTMLElement).map(
        (b) => b.getAttribute('aria-pressed') === 'true',
      );
      expect(pressed).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => i === todayIndex));

      createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({
          recurrence: { frequency: 'Weekly', intervalCount: 1, until: null, weekdays: null },
        }),
      );
    });

    it('sends the chosen weekdays for a weekly rule and keeps the interval stepper', async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);
      await chooseRepeat(fixture, 2);

      const otherIndex = (todayIndex + 3) % 7;
      weekdayButtons(fixture.nativeElement as HTMLElement)[otherIndex].click();
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-stepper')).not.toBeNull();

      createForm(compiled).dispatchEvent(new Event('submit'));
      await settle(fixture);

      // Monday-first index back to the Sunday-first day order the API uses.
      const apiDays = [
        'Sunday',
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
      ];
      const toApiDay = (index: number) => (index + 1) % 7;
      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({
          recurrence: {
            frequency: 'Weekly',
            intervalCount: 1,
            until: null,
            weekdays: [toApiDay(todayIndex), toApiDay(otherIndex)]
              .sort((a, b) => a - b)
              .map((i) => apiDays[i]),
          },
        }),
      );
    });

    it('sends the chosen weekdays in week order, not click order', async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);
      await chooseRepeat(fixture, 2);

      const buttons = () => weekdayButtons(fixture.nativeElement as HTMLElement);
      // Switch the seed weekday (today) off first, so the result doesn't depend on today's date.
      buttons()[todayIndex].click();
      await settle(fixture);
      // Click Saturday, Friday, Monday: descending week order.
      buttons()[5].click();
      await settle(fixture);
      buttons()[4].click();
      await settle(fixture);
      buttons()[0].click();
      await settle(fixture);

      createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({
          recurrence: {
            frequency: 'Weekly',
            intervalCount: 1,
            until: null,
            weekdays: ['Monday', 'Friday', 'Saturday'],
          },
        }),
      );
    });

    it('forgets the chosen weekdays when the repeat choice changes', async () => {
      const { fixture } = await setup();
      await settle(fixture);
      await chooseRepeat(fixture, 1);
      weekdayButtons(fixture.nativeElement as HTMLElement)[0].click();
      await settle(fixture);

      await chooseRepeat(fixture, 2);
      await chooseRepeat(fixture, 1);

      expect(
        weekdayButtons(fixture.nativeElement as HTMLElement).every(
          (b) => b.getAttribute('aria-pressed') === 'true',
        ),
      ).toBe(true);
    });

    it('sends the chosen weekdays with an interval of one and hides the interval stepper', async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);
      await chooseRepeat(fixture, 1);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-stepper')).not.toBeNull();
      const buttons = weekdayButtons(compiled);
      buttons[6].click(); // Sun
      buttons[5].click(); // Sat
      await settle(fixture);

      expect(buttons[5].getAttribute('aria-pressed')).toBe('false');
      expect((fixture.nativeElement as HTMLElement).querySelector('app-stepper')).toBeNull();

      createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({
          recurrence: {
            frequency: 'Daily',
            intervalCount: 1,
            until: null,
            weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
          },
        }),
      );
    });

    it('sends no weekday filter while every day is on', async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);
      await chooseRepeat(fixture, 1);

      const buttons = weekdayButtons(fixture.nativeElement as HTMLElement);
      buttons[2].click();
      buttons[2].click();
      await settle(fixture);

      createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({
          recurrence: { frequency: 'Daily', intervalCount: 1, until: null, weekdays: null },
        }),
      );
    });

    it('blocks submitting with no weekday chosen', async () => {
      const { fixture } = await setup();
      await settle(fixture);
      await chooseRepeat(fixture, 1);

      for (const button of weekdayButtons(fixture.nativeElement as HTMLElement)) {
        button.click();
      }
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Choose at least one day.');
      expect(
        createForm(compiled).querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled,
      ).toBe(true);
    });
  });

  describe('scheduling a task from a template', () => {
    const template = taskTemplate({
      id: 'template-1',
      name: 'Morning routine',
      icon: '🌅',
      color: '#0ea5e9',
    });

    it('picking a template pre-fills title/icon/color, still editable afterward', async () => {
      const { fixture } = await setup({ templates: [template] });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click(); // app-segmented-control kind picker
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'From template')!.click();
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      const pickerInput = compiled.querySelector<HTMLInputElement>('app-task-picker input')!;
      pickerInput.dispatchEvent(new Event('focus'));
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      const option = Array.from(
        compiled.querySelectorAll<HTMLButtonElement>('app-task-picker ul li button'),
      ).find((button) => button.textContent?.includes('Morning routine'))!;
      option.click();
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!.value).toBe(
        'Morning routine',
      );
      expect(compiled.querySelector<HTMLInputElement>('input[name="itemIcon"]')!.value).toBe('🌅');

      // Still editable afterward -- a one-time pre-fill, not a live binding to the template.
      setInputValue(
        compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
        'Custom title',
      );
      await settle(fixture);

      expect(
        (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
          'input[name="itemTitle"]',
        )!.value,
      ).toBe('Custom title');
    });

    it('submits via scheduleTaskFromTemplate with the exact request the service expects', async () => {
      const { fixture, calendars } = await setup({ templates: [template] });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click(); // app-segmented-control kind picker
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'From template')!.click();
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      compiled
        .querySelector<HTMLInputElement>('app-task-picker input')!
        .dispatchEvent(new Event('focus'));
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      Array.from(compiled.querySelectorAll<HTMLButtonElement>('app-task-picker ul li button'))
        .find((button) => button.textContent?.includes('Morning routine'))!
        .click();
      await settle(fixture);

      createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.scheduleTaskFromTemplate).toHaveBeenCalledWith('cal-1', {
        taskTemplateId: 'template-1',
        startDate: today,
        startTime: '09:00:00',
        recurrence: null,
        assignedTo: null,
        title: 'Morning routine',
        icon: '🌅',
        color: '#0ea5e9',
        alarms: [],
      });
      expect(calendars.createItem).not.toHaveBeenCalled();
    });

    it.each([
      [35, '35m'],
      [60, '1h'],
      [90, '1h 30m'],
    ])('shows how long a %i-minute template takes as "%s"', async (minutes, duration) => {
      const timed = taskTemplate({ totalDurationMinutes: minutes });
      const { fixture } = await setup({ templates: [timed] });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click();
      await settle(fixture);
      compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'From template')!.click();
      await settle(fixture);
      compiled = fixture.nativeElement as HTMLElement;
      compiled
        .querySelector<HTMLInputElement>('app-task-picker input')!
        .dispatchEvent(new Event('focus'));
      await settle(fixture);
      compiled = fixture.nativeElement as HTMLElement;
      Array.from(compiled.querySelectorAll<HTMLButtonElement>('app-task-picker ul li button'))
        .find((button) => button.textContent?.includes('Morning routine'))!
        .click();
      await settle(fixture);

      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).toContain(`Takes ${duration} — ends around`);
    });

    it('labels the time "Leave by" for a packing list and "Due time" otherwise', async () => {
      const bag = taskTemplate({ id: 'template-bag', name: 'School bag', kind: 'Checklist' });
      const { fixture } = await setup({ templates: [template, bag] });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click();
      await settle(fixture);
      compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'From template')!.click();
      await settle(fixture);

      const pick = async (name: string) => {
        compiled = fixture.nativeElement as HTMLElement;
        compiled
          .querySelector<HTMLInputElement>('app-task-picker input')!
          .dispatchEvent(new Event('focus'));
        await settle(fixture);
        compiled = fixture.nativeElement as HTMLElement;
        Array.from(compiled.querySelectorAll<HTMLButtonElement>('app-task-picker ul li button'))
          .find((button) => button.textContent?.includes(name))!
          .click();
        await settle(fixture);
        compiled = fixture.nativeElement as HTMLElement;
      };

      await pick('School bag');
      expect(createForm(compiled).textContent).toContain('Leave by');

      await pick('Morning routine');
      expect(createForm(compiled).textContent).not.toContain('Leave by');
    });

    it('disables the add button in template mode until a template is picked', async () => {
      const { fixture } = await setup({ templates: [template] });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click(); // app-segmented-control kind picker
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      setInputValue(
        compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
        'Something',
      );
      findButtonByText(compiled, 'From template')!.click();
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      expect(findButtonByText(compiled, 'Save')!.disabled).toBe(true);
    });

    it('hides the all-day checkbox in template mode', async () => {
      const { fixture } = await setup({ templates: [template] });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click(); // app-segmented-control kind picker
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('All day');

      findButtonByText(compiled, 'From template')!.click();
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).not.toContain('All day');
    });
  });

  describe('template library scoping by assignee', () => {
    it('loads the template library for the child picked as assignee', async () => {
      const members: AssignableMember[] = [
        { userId: 'child-1', givenName: 'Sam', familyName: 'Kid' },
      ];
      const { fixture, taskLibrary } = await setup({
        calendars: { listAssignableMembers: vi.fn(async () => members) },
        guardians: { listMyChildren: vi.fn(async () => [childSummary({ id: 'child-1' })]) },
      });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click(); // app-segmented-control kind picker
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      selectValue(
        compiled.querySelector<HTMLSelectElement>('select[name="itemAssignee"]')!,
        'child-1',
      );
      await settle(fixture);

      expect(taskLibrary.listTaskTemplates).toHaveBeenCalledWith('child-1');
    });

    it("clears the template library when the assignee is not one of the guardian's children", async () => {
      const members: AssignableMember[] = [
        { userId: 'guardian-2', givenName: 'Jo', familyName: 'Adult' },
      ];
      const { fixture, taskLibrary } = await setup({
        calendars: { listAssignableMembers: vi.fn(async () => members) },
      });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click(); // app-segmented-control kind picker
      await settle(fixture);
      vi.mocked(taskLibrary.clearTemplates!).mockClear();

      compiled = fixture.nativeElement as HTMLElement;
      selectValue(
        compiled.querySelector<HTMLSelectElement>('select[name="itemAssignee"]')!,
        'guardian-2',
      );
      await settle(fixture);

      expect(taskLibrary.clearTemplates).toHaveBeenCalled();
      expect(taskLibrary.listTaskTemplates).not.toHaveBeenCalledWith('guardian-2');
    });
  });

  describe('alarms', () => {
    function alarmChip(root: ParentNode, label: string): HTMLButtonElement | undefined {
      return Array.from(
        root.querySelectorAll<HTMLButtonElement>('app-alarm-picker button[aria-pressed]'),
      ).find((button) => button.textContent?.trim() === label);
    }

    function alarmChipLabels(root: ParentNode): string[] {
      return Array.from(
        root.querySelectorAll<HTMLButtonElement>('app-alarm-picker button[aria-pressed]'),
      ).map((button) => button.textContent!.trim());
    }

    it('creates an event with the picked alarm and says alarms only reach subscribed calendar apps', async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      const form = createForm(compiled);
      expect(form.textContent).toContain('Up to 3 alarms.');
      expect(form.textContent).toContain(
        'Alarms only work in calendar apps subscribed to this calendar’s link. Some apps (Google Calendar) ignore them.',
      );
      setInputValue(
        compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
        'Dentist',
      );
      alarmChip(form, '2 hours before')!.click();
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      expect(alarmChip(createForm(compiled), '2 hours before')!.getAttribute('aria-pressed')).toBe(
        'true',
      );
      createForm(compiled).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({ title: 'Dentist', alarms: [-120] }),
      );
    });

    it('offers the timed presets, swaps to the all-day presets and drops a timed pick when all-day is switched on', async () => {
      const { fixture, calendars } = await setup();
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      expect(alarmChipLabels(createForm(compiled))).toEqual([
        'At start',
        '5 minutes before',
        '15 minutes before',
        '30 minutes before',
        '1 hour before',
        '2 hours before',
        '1 day before',
      ]);
      setInputValue(compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!, 'Trip');
      alarmChip(createForm(compiled), '1 day before')!.click();
      await settle(fixture);

      findToggle(createForm(fixture.nativeElement as HTMLElement), 'All day').click();
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      expect(alarmChipLabels(createForm(compiled))).toEqual([
        'On the day at 09:00',
        'The day before at 18:00',
        'The day before at 09:00',
        '2 days before at 09:00',
      ]);
      alarmChip(createForm(compiled), 'On the day at 09:00')!.click();
      await settle(fixture);

      createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({ alarms: [540] }),
      );
    });

    it('disables the remaining chips once three alarms are picked', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      for (const label of ['At start', '5 minutes before', '1 hour before']) {
        alarmChip(createForm(fixture.nativeElement as HTMLElement), label)!.click();
        await settle(fixture);
      }

      const form = createForm(fixture.nativeElement as HTMLElement);
      expect(alarmChip(form, '15 minutes before')!.disabled).toBe(true);
      expect(alarmChip(form, 'At start')!.disabled).toBe(false);

      alarmChip(form, 'At start')!.click();
      await settle(fixture);

      expect(
        alarmChip(createForm(fixture.nativeElement as HTMLElement), '15 minutes before')!.disabled,
      ).toBe(false);
    });

    it('sends the picked alarm when scheduling from a template', async () => {
      const { fixture, calendars } = await setup({ templates: [taskTemplate()] });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click();
      await settle(fixture);
      compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'From template')!.click();
      await settle(fixture);
      compiled = fixture.nativeElement as HTMLElement;
      compiled
        .querySelector<HTMLInputElement>('app-task-picker input')!
        .dispatchEvent(new Event('focus'));
      await settle(fixture);
      compiled = fixture.nativeElement as HTMLElement;
      Array.from(compiled.querySelectorAll<HTMLButtonElement>('app-task-picker ul li button'))
        .find((button) => button.textContent?.includes('Morning routine'))!
        .click();
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      alarmChip(createForm(compiled), '5 minutes before')!.click();
      await settle(fixture);

      createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.scheduleTaskFromTemplate).toHaveBeenCalledWith(
        'cal-1',
        expect.objectContaining({ alarms: [-5] }),
      );
    });
  });

  describe('the create page', () => {
    const root = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
    const titleField = (fixture: ComponentFixture<unknown>) =>
      root(fixture).querySelector<HTMLInputElement>('input[name="itemTitle"]')!;
    const startField = (fixture: ComponentFixture<unknown>) =>
      root(fixture).querySelector<HTMLInputElement>('input[aria-label="Start date"]')!;

    async function type(fixture: ComponentFixture<unknown>, title: string): Promise<void> {
      setInputValue(titleField(fixture), title);
      await settle(fixture);
    }

    async function press(fixture: ComponentFixture<unknown>, text: string): Promise<void> {
      findButtonByText(root(fixture), text)!.click();
      await settle(fixture);
    }

    async function open(stubs: Stubs = {}) {
      const result = await setup(stubs);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await settle(result.fixture);
      return { ...result, navigate };
    }

    describe('start date', () => {
      it('is today when opened directly', async () => {
        const { fixture } = await open();
        expect(startField(fixture).value).toBe(today);
      });

      it('is the anchor for the day view', async () => {
        const { fixture } = await open({ url: '/?view=day&date=2031-03-05' });
        expect(startField(fixture).value).toBe('2031-03-05');
      });

      it('is the first day of the period when today is outside it', async () => {
        const { fixture } = await open({ url: '/?view=month&date=2031-03-05' });
        expect(startField(fixture).value).toBe('2031-03-01');
      });

      it('is today when today is inside the period', async () => {
        const { fixture } = await open({ url: `/?view=week&date=${addDays(today, -2)}` });
        expect(startField(fixture).value).toBe(today);
      });

      it('falls back to today for garbage params', async () => {
        const { fixture } = await open({ url: '/?view=year&date=2026-02-31' });
        expect(startField(fixture).value).toBe(today);
      });
    });

    it('Save creates the item and returns to the calendar with the handed-over view and date', async () => {
      const { fixture, calendars, navigate } = await open({ url: '/?view=month&date=2031-03-05' });
      await type(fixture, 'Concert');
      await press(fixture, 'Save');

      expect(calendars.createItem).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/guardian/calendar'], {
        queryParams: { view: 'month', date: '2031-03-05' },
      });
    });

    it('Save from a direct open returns to the bare calendar URL', async () => {
      const { fixture, navigate } = await open();
      await type(fixture, 'Concert');
      await press(fixture, 'Save');

      expect(navigate).toHaveBeenCalledWith(['/guardian/calendar'], { queryParams: null });
    });

    it('Cancel returns without calling the service', async () => {
      const { fixture, calendars, navigate } = await open({ url: '/?view=week&date=2031-03-05' });
      await type(fixture, 'Concert');
      await press(fixture, 'Cancel');

      expect(calendars.createItem).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/guardian/calendar'], {
        queryParams: { view: 'week', date: '2031-03-05' },
      });
    });

    it('Save and add another keeps calendar, kind and date, confirms and focuses the title', async () => {
      const home = calendarSummary();
      const school = calendarSummary({ id: 'cal-2', name: 'School', icon: '🏫' });
      const { fixture, calendars, navigate } = await open({
        url: '/?view=day&date=2031-03-05',
        calendars: { listMyCalendars: vi.fn(async () => [home, school]) },
      });
      document.body.appendChild(root(fixture));
      selectValue(root(fixture).querySelector<HTMLSelectElement>('#itemCalendar')!, 'cal-2');
      await settle(fixture);
      await press(fixture, 'Task');
      await type(fixture, 'Homework');
      await press(fixture, 'Save and add another');

      expect(calendars.createItem).toHaveBeenCalledWith('cal-2', expect.anything());
      expect(navigate).not.toHaveBeenCalled();
      expect(root(fixture).querySelector('[role="status"]')!.textContent).toContain(
        'Added "Homework".',
      );
      expect(titleField(fixture).value).toBe('');
      expect(document.activeElement).toBe(titleField(fixture));
      expect(root(fixture).querySelector<HTMLSelectElement>('#itemCalendar')!.value).toBe('cal-2');
      expect(
        root(fixture).querySelector<HTMLInputElement>('input[aria-label="Due date"]')!.value,
      ).toBe('2031-03-05');
      root(fixture).remove();
    });

    it('a failed save shows the error, keeps every field and does not navigate', async () => {
      const { fixture, navigate } = await open({
        calendars: { createItem: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });
      await type(fixture, 'Concert');
      await press(fixture, 'Save');

      expect(root(fixture).textContent).toContain(
        'Unable to create this event. Check the details and try again.',
      );
      expect(titleField(fixture).value).toBe('Concert');
      expect(navigate).not.toHaveBeenCalled();
    });

    it.each([
      ['typing a title', (fixture: ComponentFixture<unknown>) => type(fixture, 'Two')],
      ['changing the type', (fixture: ComponentFixture<unknown>) => press(fixture, 'Task')],
    ])('%s clears the confirmation of the previous item', async (_, edit) => {
      const { fixture } = await open();
      await type(fixture, 'One');
      await press(fixture, 'Save and add another');
      expect(root(fixture).querySelector('[role="status"]')).not.toBeNull();

      await edit(fixture);

      expect(root(fixture).querySelector('[role="status"]')).toBeNull();
    });

    it('a failed Save and add another shows no confirmation and clears an earlier one', async () => {
      const createItem = vi
        .fn<CalendarsService['createItem']>()
        .mockResolvedValueOnce({} as never)
        .mockRejectedValueOnce(new Error('boom'));
      const { fixture } = await open({ calendars: { createItem } });
      await type(fixture, 'One');
      await press(fixture, 'Save and add another');
      expect(root(fixture).querySelector('[role="status"]')).not.toBeNull();

      await type(fixture, 'Two');
      await press(fixture, 'Save and add another');

      expect(root(fixture).querySelector('[role="status"]')).toBeNull();
      expect(titleField(fixture).value).toBe('Two');
    });

    it('ignores a second submit while the first is in flight', async () => {
      const pending = deferred<never>();
      const createItem = vi.fn(() => pending.promise);
      const { fixture } = await open({ calendars: { createItem } });
      await type(fixture, 'Concert');
      createForm(root(fixture)).dispatchEvent(new Event('submit'));
      createForm(root(fixture)).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(createItem).toHaveBeenCalledTimes(1);
      pending.resolve({} as never);
      await settle(fixture);
    });

    it('shows a message and no form for a user who can only view', async () => {
      const { fixture } = await open({
        calendars: { listMyCalendars: vi.fn(async () => [calendarSummary({ role: 'Viewer' })]) },
      });

      expect(root(fixture).querySelector('form')).toBeNull();
      expect(root(fixture).textContent).toContain('You need a calendar you can add to.');
    });

    it('shows the load error when the calendar list fails', async () => {
      const { fixture } = await open({
        calendars: { listMyCalendars: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });

      expect(root(fixture).querySelector('form')).toBeNull();
      expect(root(fixture).textContent).toContain('Unable to load your calendars.');
    });

    it('shows the loading text before the calendars arrive', async () => {
      const { fixture } = await setup();
      fixture.detectChanges();

      expect(root(fixture).textContent).toContain('Loading your calendars…');
    });
  });
});
