import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AssignableMember,
  CalendarOccurrence,
  CalendarSummary,
  CalendarsService,
} from '../../../../core/calendars.service';
import { toIsoDate, todayIsoDate } from '../../../../core/date-utils';
import { ChildSummary, GuardiansService } from '../../../../core/guardians.service';
import { TaskLibraryService, TaskTemplate } from '../../../../core/task-library.service';
import { TranslationService } from '../../../../core/i18n/translation.service';
import { UsersService } from '../../../../core/users.service';
import { CalendarAgenda } from './agenda';
import { FlatOccurrence, nestOccurrence } from '../../../../../testing/occurrence-fixture';
import { disableFeatures } from '../../../../../testing/features-fixture';

describe('CalendarAgenda', () => {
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

  // startsAt/dueAt are given as UTC instants ("...Z") whose date component is exactly the intended
  // local calendar day. Since occurrencesByDate groups by toIsoDateInTimeZone(instant, 'UTC') (the
  // UsersService stub below fixes timeZoneId to 'UTC'), and buildDays' day.date strings never go
  // through any time zone conversion, this keeps fixtures and day buckets aligned everywhere.
  function occurrence(
    overrides: Partial<FlatOccurrence<CalendarOccurrence>> = {},
  ): CalendarOccurrence {
    return nestOccurrence<CalendarOccurrence>({
      itemId: 'item-1',
      kind: 'Event',
      title: 'Dentist',
      icon: '🦷',
      iconOverride: null,
      color: '#112233',
      startsAt: `${today}T09:00:00Z`,
      endsAt: `${today}T10:00:00Z`,
      dueAt: null,
      isAllDay: false,
      isCompleted: false,
      isSkipped: false,
      isRepeating: false,
      createdBy: 'guardian-1',
      lastModifiedBy: 'guardian-1',
      assignedTo: null,
      calendarId: 'cal-1',
      calendarName: 'Home',
      ...overrides,
    });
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
      imports: [CalendarAgenda],
      providers: [
        provideRouter([]),
        { provide: UsersService, useValue: usersStub },
        { provide: CalendarsService, useValue: calendarsStub },
        { provide: GuardiansService, useValue: guardiansStub },
        { provide: TaskLibraryService, useValue: taskLibraryStub },
      ],
    }).compileComponents();

    if (stubs.url) {
      await TestBed.inject(Router).navigateByUrl(stubs.url);
    }

    const fixture = TestBed.createComponent(CalendarAgenda);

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

  // The edit form, anchored on its own title input (see createForm).
  function editForm(fixture: { nativeElement: unknown }): HTMLFormElement {
    return (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLInputElement>('input[name="editTitle"]')!
      .closest('form')!;
  }

  // Fixes "today" for the component, e.g. freezeToday(2026, 10, 13) is Friday 13 November 2026.
  // The top-level afterEach restores real timers.
  function freezeToday(year: number, monthIndex: number, day: number): void {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(year, monthIndex, day));
  }

  function viewTitle(compiled: HTMLElement): string {
    return compiled.querySelector('h3')!.textContent!.trim();
  }

  // The month grid button of the day whose first span (the day number) reads `label`.
  function monthCell(compiled: HTMLElement, label: string): HTMLButtonElement | undefined {
    return Array.from(compiled.querySelectorAll<HTMLButtonElement>('app-month-grid button')).find(
      (button) => button.querySelector('span')?.textContent?.trim() === label,
    );
  }

  // The agenda list item that contains `title`.
  function row(compiled: HTMLElement, title: string): HTMLLIElement | undefined {
    return Array.from(compiled.querySelectorAll<HTMLLIElement>('li')).find((item) =>
      item.textContent?.includes(title),
    );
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

  // ----- Loading / empty / error -----

  it('shows the loading message before the week resolves', async () => {
    const { fixture } = await setup();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Loading your calendars…');
  });

  it('shows the empty state once loading finishes with no occurrences', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).not.toContain('Loading your calendars…');
    expect(compiled.textContent).toContain('Nothing planned this week.');
  });

  it('shows the translated error message when listMyCalendars rejects', async () => {
    const { fixture } = await setup({
      calendars: { listMyCalendars: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Unable to load your calendars.');
  });

  describe('Subscribe link', () => {
    function subscribeLink(fixture: ComponentFixture<unknown>): HTMLAnchorElement | null {
      const links = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a'),
      );
      return (
        links.find((a) =>
          a.textContent?.includes('Subscribe to your calendars in Manage calendars'),
        ) ?? null
      );
    }

    it('shows one link to Manage calendars when the user has calendars', async () => {
      const { fixture } = await setup({
        calendars: { listMyCalendars: vi.fn(async () => [calendarSummary(), calendarSummary()]) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      const link = subscribeLink(fixture);
      expect(link).not.toBeNull();
      expect(link?.getAttribute('href')).toBe('/guardian/admin#manage-calendars');
      expect(
        Array.from(compiled.querySelectorAll('a')).filter((a) =>
          a.textContent?.includes('Subscribe to your calendars'),
        ),
      ).toHaveLength(1);
    });

    it('no longer renders per-calendar subscribe panels', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      expect(
        (fixture.nativeElement as HTMLElement).querySelector('app-calendar-subscribe'),
      ).toBeNull();
    });

    it('hides the link when the user has no calendars', async () => {
      const { fixture } = await setup({ calendars: { listMyCalendars: vi.fn(async () => []) } });
      await settle(fixture);

      expect(subscribeLink(fixture)).toBeNull();
    });

    it('hides the link when listMyCalendars fails', async () => {
      const { fixture } = await setup({
        calendars: { listMyCalendars: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });
      await settle(fixture);

      expect(subscribeLink(fixture)).toBeNull();
    });
  });

  it('shows the translated error message when listOccurrencesInRange rejects', async () => {
    const { fixture } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Unable to load your calendars.');
  });

  it('requests the current week (today through six days ahead) on first load', async () => {
    const { fixture, calendars } = await setup();
    await settle(fixture);

    expect(calendars.listOccurrencesInRange).toHaveBeenCalledWith(today, addDays(today, 6), true);
  });

  // ----- Grouping and ordering -----

  it('groups occurrences under the correct day and orders same-day items by time', async () => {
    const tomorrow = addDays(today, 1);
    const early = occurrence({
      itemId: 'early',
      title: 'Early meeting',
      startsAt: `${today}T08:00:00Z`,
      endsAt: `${today}T08:30:00Z`,
    });
    const late = occurrence({
      itemId: 'late',
      title: 'Late meeting',
      startsAt: `${today}T18:00:00Z`,
      endsAt: `${today}T18:30:00Z`,
    });
    const nextDay = occurrence({
      itemId: 'tomorrow',
      title: 'Tomorrow item',
      startsAt: `${tomorrow}T09:00:00Z`,
      endsAt: `${tomorrow}T09:30:00Z`,
    });

    // Deliberately out of order to prove the component sorts, not just echoes fixture order.
    const { fixture } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [late, nextDay, early]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const text = compiled.textContent ?? '';
    expect(text.indexOf('Early meeting')).toBeLessThan(text.indexOf('Late meeting'));
    expect(text.indexOf('Late meeting')).toBeLessThan(text.indexOf('Tomorrow item'));
  });

  it('orders same-day items starting at the same time by name', async () => {
    const at = (itemId: string, title: string) =>
      occurrence({
        itemId,
        title,
        startsAt: `${today}T08:00:00Z`,
        endsAt: `${today}T08:30:00Z`,
      });

    const { fixture } = await setup({
      calendars: {
        listOccurrencesInRange: vi.fn(async () => [at('c', 'Swimming'), at('a', 'Dentist')]),
      },
    });
    await settle(fixture);

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text.indexOf('Dentist')).toBeLessThan(text.indexOf('Swimming'));
  });

  it('groups a task by its due date, not its (absent) start date', async () => {
    const task = occurrence({
      itemId: 'task-1',
      kind: 'Task',
      title: 'Buy groceries',
      startsAt: null,
      endsAt: null,
      dueAt: `${today}T17:00:00Z`,
    });

    const { fixture } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [task]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Buy groceries');
    expect(compiled.textContent).not.toContain('Nothing planned this week.');
  });

  it('renders "All day" instead of a time range for an all-day occurrence', async () => {
    const allDay = occurrence({ itemId: 'all-day', title: 'Field trip', isAllDay: true });

    const { fixture } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [allDay]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('All day');
  });

  // ----- Navigation -----

  it('requests the previous week and shifts every displayed day back seven days', async () => {
    const { fixture, calendars } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Previous week')!.click();
    await settle(fixture);

    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      addDays(today, -7),
      addDays(today, -1),
      true,
    );
  });

  it('requests the next week and shifts every displayed day forward seven days', async () => {
    const { fixture, calendars } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Next week')!.click();
    await settle(fixture);

    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      addDays(today, 7),
      addDays(today, 13),
      true,
    );
  });

  it('an occurrence outside the visible week is not shown even though it was returned', async () => {
    // The stub ignores from/to and always returns the same fixed-today occurrence -- once the
    // component has navigated away to next week, that occurrence's date no longer falls in any of
    // the seven displayed days, so it must be filtered out of every bucket.
    const fixedToday = occurrence({ itemId: 'today-item', title: 'Today only' });
    const { fixture } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [fixedToday]) },
    });
    await settle(fixture);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Today only');

    findButtonByText(fixture.nativeElement as HTMLElement, 'Next week')!.click();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).not.toContain('Today only');
  });

  it('shows the empty state when occurrences() holds only out-of-range items (e.g. stale data after navigating)', async () => {
    const fixedToday = occurrence({ itemId: 'today-item', title: 'Today only' });
    const { fixture } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [fixedToday]) },
    });
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Next week')!.click();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).not.toContain('Today only');
    expect(compiled.textContent).toContain('Nothing planned this week.');
  });

  // ----- Calendar visibility filter -----

  it('does not show the calendar filter when the guardian has only one calendar', async () => {
    const { fixture } = await setup({
      calendars: { listMyCalendars: vi.fn(async () => [calendarSummary()]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).not.toContain('Calendars');
  });

  it('shows a filter checkbox per calendar once there is more than one, and hiding one filters its items', async () => {
    const home = calendarSummary({ id: 'cal-1', name: 'Home' });
    const school = calendarSummary({ id: 'cal-2', name: 'School' });
    const homeItem = occurrence({
      itemId: 'home-item',
      title: 'Home item',
      calendarId: 'cal-1',
      calendarName: 'Home',
    });
    const schoolItem = occurrence({
      itemId: 'school-item',
      title: 'School item',
      calendarId: 'cal-2',
      calendarName: 'School',
    });

    const { fixture } = await setup({
      calendars: {
        listMyCalendars: vi.fn(async () => [home, school]),
        listOccurrencesInRange: vi.fn(async () => [homeItem, schoolItem]),
      },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Home item');
    expect(compiled.textContent).toContain('School item');

    // app-toggle's ariaLabel is bound to the calendar name, so it identifies the toggle directly.
    const homeToggle = findToggle(compiled, 'Home');
    expect(toggleIsChecked(homeToggle)).toBe(true);

    homeToggle.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).not.toContain('Home item');
    expect(compiled.textContent).toContain('School item');
  });

  // CalendarsService.listMyCalendars sorts by name; the page keeps that order.
  it('lists the calendar filter toggles in the order the service returns them', async () => {
    const { fixture } = await setup({
      calendars: {
        listMyCalendars: vi.fn(async () => [
          calendarSummary({ id: 'cal-2', name: 'School' }),
          calendarSummary({ id: 'cal-1', name: 'Home' }),
        ]),
      },
    });
    await settle(fixture);

    const labels = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button[role="switch"]'),
    )
      .map((b) => b.getAttribute('aria-label'))
      .filter((label) => label === 'Home' || label === 'School');
    expect(labels).toEqual(['School', 'Home']);
  });

  it('shows the empty state once the only visible calendar is hidden, even though occurrences() is non-empty', async () => {
    const { fixture } = await setup({
      calendars: {
        listMyCalendars: vi.fn(async () => [
          calendarSummary({ id: 'cal-1' }),
          calendarSummary({ id: 'cal-2', name: 'School' }),
        ]),
        listOccurrencesInRange: vi.fn(async () => [occurrence({ calendarId: 'cal-1' })]),
      },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const homeToggle = findToggle(compiled);
    homeToggle.click();
    await settle(fixture);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Nothing planned this week.',
    );
  });

  // ----- Task completion toggle -----

  it('toggles an incomplete task to complete with the exact calendar/item/date/completion args', async () => {
    const task = occurrence({
      itemId: 'task-1',
      kind: 'Task',
      title: 'Feed cat',
      startsAt: null,
      endsAt: null,
      dueAt: `${today}T09:00:00Z`,
    });
    const { fixture, calendars } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [task]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const toggle = findToggle(compiled);
    expect(toggleIsChecked(toggle)).toBe(false);

    toggle.click();
    await settle(fixture);

    expect(calendars.setTaskCompletion).toHaveBeenCalledWith('cal-1', 'task-1', today, true, null);
    expect(toggleIsChecked(findToggle(fixture.nativeElement as HTMLElement))).toBe(true);
  });

  it('disables the completion checkbox for a task due on a future day', async () => {
    const tomorrow = addDays(today, 1);
    const task = occurrence({
      itemId: 'task-1',
      kind: 'Task',
      title: 'Feed cat',
      startsAt: null,
      endsAt: null,
      dueAt: `${tomorrow}T09:00:00Z`,
    });
    const { fixture, calendars } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [task]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const toggle = findToggle(compiled);
    expect(toggle.disabled).toBe(true);

    toggle.click();
    await settle(fixture);

    expect(calendars.setTaskCompletion).not.toHaveBeenCalled();
  });

  it('shows an error and leaves completion unchanged when toggling a task fails', async () => {
    const task = occurrence({
      itemId: 'task-1',
      kind: 'Task',
      title: 'Feed cat',
      startsAt: null,
      endsAt: null,
      dueAt: `${today}T09:00:00Z`,
    });
    const { fixture } = await setup({
      calendars: {
        listOccurrencesInRange: vi.fn(async () => [task]),
        setTaskCompletion: vi.fn(async () => Promise.reject(new Error('boom'))),
      },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findToggle(compiled).click();
    await settle(fixture);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Unable to update this task.',
    );
    expect(toggleIsChecked(findToggle(fixture.nativeElement as HTMLElement))).toBe(false);
  });

  // ----- Delete -----

  it('asks for confirmation before deleting, and cancelling makes no service call', async () => {
    const item = occurrence({ itemId: 'item-1', title: 'Dentist' });
    const { fixture, calendars } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Delete')!.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Delete this?');

    findButtonByText(compiled, 'Cancel')!.click();
    await settle(fixture);

    expect(calendars.deleteItem).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Delete this?');
  });

  it('deletes the item with the exact calendar/item ids and removes it from the list without reloading', async () => {
    const item = occurrence({ itemId: 'item-1', title: 'Dentist', calendarId: 'cal-1' });
    const { fixture, calendars } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Delete')!.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Confirm')!.click();
    await settle(fixture);

    expect(calendars.deleteItem).toHaveBeenCalledWith('cal-1', 'item-1');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Nothing planned this week.',
    );
    // Deletion updates the occurrences signal in place -- it must not re-fetch the week.
    expect(calendars.listOccurrencesInRange).toHaveBeenCalledTimes(1);
  });

  it('shows an error and keeps the item when deletion fails', async () => {
    const item = occurrence({ itemId: 'item-1', title: 'Dentist' });
    const { fixture } = await setup({
      calendars: {
        listOccurrencesInRange: vi.fn(async () => [item]),
        deleteItem: vi.fn(async () => Promise.reject(new Error('boom'))),
      },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Delete')!.click();
    await settle(fixture);
    compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Confirm')!.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Unable to delete this item.');
    expect(compiled.textContent).toContain('Dentist');
  });

  it('warns that deleting a repeating item deletes every day of it', async () => {
    const item = occurrence({ itemId: 'item-1', isRepeating: true });
    const { fixture } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
    });
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Delete')!.click();
    await settle(fixture);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Delete every day of this?',
    );
  });

  // ----- Skip one day (docs/backend/analysis/skip-occurrences.md) -----

  describe('skipping one day', () => {
    it('offers Skip day only on an occurrence of a repeating item', async () => {
      const { fixture } = await setup({
        calendars: {
          listOccurrencesInRange: vi.fn(async () => [
            occurrence({ itemId: 'once', title: 'Dentist' }),
            occurrence({ itemId: 'weekly', title: 'Football', isRepeating: true }),
          ]),
        },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(
        Array.from(compiled.querySelectorAll('button')).filter(
          (button) => button.textContent?.trim() === 'Skip day',
        ),
      ).toHaveLength(1);
    });

    it('asks for confirmation, and cancelling makes no service call', async () => {
      const item = occurrence({ itemId: 'item-1', isRepeating: true });
      const { fixture, calendars } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement as HTMLElement, 'Skip day')!.click();
      await settle(fixture);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Skip just this day?');

      findButtonByText(fixture.nativeElement as HTMLElement, 'Cancel')!.click();
      await settle(fixture);

      expect(calendars.setOccurrenceSkip).not.toHaveBeenCalled();
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
        'Skip just this day?',
      );
    });

    it('skips the day with the exact ids and date, and shows it muted with Restore without reloading', async () => {
      const item = occurrence({
        itemId: 'item-1',
        calendarId: 'cal-1',
        title: 'Football',
        isRepeating: true,
      });
      const { fixture, calendars } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement as HTMLElement, 'Skip day')!.click();
      await settle(fixture);
      findButtonByText(fixture.nativeElement as HTMLElement, 'Skip')!.click();
      await settle(fixture);

      expect(calendars.setOccurrenceSkip).toHaveBeenCalledWith('cal-1', 'item-1', today, true);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Skipped');
      expect(findButtonByText(compiled, 'Restore')).toBeTruthy();
      expect(findButtonByText(compiled, 'Edit')).toBeFalsy();
      expect(findButtonByText(compiled, 'Skip day')).toBeFalsy();
      expect(calendars.listOccurrencesInRange).toHaveBeenCalledTimes(1);
    });

    it('restores a skipped day, hiding a skipped task’s completion toggle until then', async () => {
      const item = occurrence({
        itemId: 'item-1',
        calendarId: 'cal-1',
        kind: 'Task',
        startsAt: null,
        endsAt: null,
        dueAt: `${today}T09:00:00Z`,
        isRepeating: true,
        isSkipped: true,
      });
      const { fixture, calendars } = await setup({
        calendars: {
          listOccurrencesInRange: vi.fn(async () => [item]),
          setOccurrenceSkip: vi.fn(async () => ({
            itemId: 'item-1',
            occurrenceDate: today,
            isSkipped: false,
          })),
        },
      });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('button[aria-label="Mark as done"]')).toBeNull();

      findButtonByText(compiled, 'Restore')!.click();
      await settle(fixture);

      expect(calendars.setOccurrenceSkip).toHaveBeenCalledWith('cal-1', 'item-1', today, false);
      compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).not.toContain('Skipped');
      expect(compiled.querySelector('button[aria-label="Mark as done"]')).toBeTruthy();
      expect(findButtonByText(compiled, 'Skip day')).toBeTruthy();
    });

    it('shows an error and keeps the day when skipping fails', async () => {
      const item = occurrence({ itemId: 'item-1', isRepeating: true });
      const { fixture } = await setup({
        calendars: {
          listOccurrencesInRange: vi.fn(async () => [item]),
          setOccurrenceSkip: vi.fn(async () => Promise.reject(new Error('boom'))),
        },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement as HTMLElement, 'Skip day')!.click();
      await settle(fixture);
      findButtonByText(fixture.nativeElement as HTMLElement, 'Skip')!.click();
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Unable to skip this day.');
      expect(compiled.textContent).not.toContain('Restore');
    });

    it('skips a template-scheduled run as a whole, for the day it is shown under', async () => {
      const subtasks = ['sub-1', 'sub-2'].map((subtaskId, index) =>
        occurrence({
          itemId: 'run-1',
          calendarId: 'cal-1',
          kind: 'Task',
          parentTitle: 'Morning routine',
          subtaskId,
          title: `Step ${index + 1}`,
          startsAt: `${today}T08:0${index}:00Z`,
          isRepeating: true,
        }),
      );
      const { fixture, calendars } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => subtasks) },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement as HTMLElement, 'Skip day')!.click();
      await settle(fixture);
      findButtonByText(fixture.nativeElement as HTMLElement, 'Skip')!.click();
      await settle(fixture);

      expect(calendars.setOccurrenceSkip).toHaveBeenCalledExactlyOnceWith(
        'cal-1',
        'run-1',
        today,
        true,
      );
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelectorAll('button[aria-label="Mark as done"]')).toHaveLength(0);
      expect(findButtonByText(compiled, 'Restore')).toBeTruthy();
    });
  });

  // ----- Edit -----

  it('prefills the edit form from the occurrence and saves details + reschedule with exact args, then reloads', async () => {
    const item = occurrence({
      itemId: 'item-1',
      title: 'Dentist',
      color: '#abcdef',
      calendarId: 'cal-1',
      startsAt: `${today}T09:00:00Z`,
      endsAt: `${today}T10:00:00Z`,
      isAllDay: false,
    });
    const { fixture, calendars } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Edit')!.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    const titleInput = compiled.querySelector<HTMLInputElement>('input[name="editTitle"]')!;
    expect(titleInput.value).toBe('Dentist');

    setInputValue(titleInput, 'Dentist checkup');
    await settle(fixture);

    compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);

    expect(calendars.updateItemDetails).toHaveBeenCalledWith('cal-1', 'item-1', {
      title: 'Dentist checkup',
      icon: null,
      color: '#abcdef',
    });
    expect(calendars.rescheduleItem).toHaveBeenCalledWith('cal-1', 'item-1', {
      schedule: {
        kind: 0,
        startsAt: { date: today, time: '09:00:00' },
        endsAt: { date: today, time: '10:00:00' },
        isAllDay: false,
      },
    });
    // Success closes the edit form and reloads the week (initial load + this reload).
    expect(calendars.listOccurrencesInRange).toHaveBeenCalledTimes(2);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('input[name="editTitle"]'),
    ).toBeNull();
  });

  it('moves the end along with the start in the edit form, across midnight when needed', async () => {
    const item = occurrence({
      itemId: 'item-1',
      title: 'Dentist',
      calendarId: 'cal-1',
      startsAt: `${today}T09:00:00Z`,
      endsAt: `${today}T09:30:00Z`,
      isAllDay: false,
    });
    const { fixture, calendars } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
    });
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Edit')!.click();
    await settle(fixture);

    const form = (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLInputElement>('input[name="editTitle"]')!
      .closest('form')!;
    setInputValue(form.querySelector<HTMLInputElement>('input[aria-label="Start time"]')!, '23:45');
    await settle(fixture);

    form.dispatchEvent(new Event('submit'));
    await settle(fixture);

    expect(calendars.rescheduleItem).toHaveBeenCalledWith('cal-1', 'item-1', {
      schedule: {
        kind: 0,
        startsAt: { date: today, time: '23:45:00' },
        endsAt: { date: addDays(today, 1), time: '00:15:00' },
        isAllDay: false,
      },
    });
  });

  it('stores an all-day event reschedule with a sentinel 00:00 time and an exclusive end date one day later', async () => {
    const item = occurrence({
      itemId: 'item-1',
      title: 'Field trip',
      calendarId: 'cal-1',
      isAllDay: true,
      startsAt: `${today}T00:00:00Z`,
      endsAt: `${addDays(today, 1)}T00:00:00Z`, // stored exclusive: inclusive display day is `today`
    });
    const { fixture, calendars } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Edit')!.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);

    expect(calendars.rescheduleItem).toHaveBeenCalledWith('cal-1', 'item-1', {
      schedule: {
        kind: 0,
        startsAt: { date: today, time: '00:00:00' },
        endsAt: { date: addDays(today, 1), time: '00:00:00' },
        isAllDay: true,
      },
    });
  });

  it('reschedules a task by its due date', async () => {
    const item = occurrence({
      itemId: 'task-1',
      kind: 'Task',
      title: 'Buy groceries',
      calendarId: 'cal-1',
      startsAt: null,
      endsAt: null,
      dueAt: `${today}T17:00:00Z`,
      isAllDay: false,
    });
    const { fixture, calendars } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Edit')!.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);

    expect(calendars.rescheduleItem).toHaveBeenCalledWith('cal-1', 'task-1', {
      schedule: { kind: 1, dueDate: { date: today, time: '17:00:00' }, isAllDay: false },
    });
  });

  it('shows an edit error and keeps the form open (does not reload) when saving fails', async () => {
    const item = occurrence({ itemId: 'item-1', title: 'Dentist' });
    const { fixture, calendars } = await setup({
      calendars: {
        listOccurrencesInRange: vi.fn(async () => [item]),
        updateItemDetails: vi.fn(async () => Promise.reject(new Error('boom'))),
      },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Edit')!.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    compiled.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain(
      'Unable to update this item. Check the details and try again.',
    );
    expect(compiled.querySelector('input[name="editTitle"]')).not.toBeNull();
    expect(calendars.listOccurrencesInRange).toHaveBeenCalledTimes(1);
  });

  it('disables the Save button while the edit title is blank', async () => {
    const item = occurrence({ itemId: 'item-1', title: 'Dentist' });
    const { fixture } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Edit')!.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    const titleInput = compiled.querySelector<HTMLInputElement>('input[name="editTitle"]')!;
    setInputValue(titleInput, '   ');
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    expect(findButtonByText(compiled, 'Save')!.disabled).toBe(true);
  });

  describe('edit form', () => {
    function eventItem(overrides: Partial<FlatOccurrence<CalendarOccurrence>> = {}) {
      return occurrence({ itemId: 'item-1', title: 'Dentist', ...overrides });
    }

    function taskItem(overrides: Partial<FlatOccurrence<CalendarOccurrence>> = {}) {
      return occurrence({
        itemId: 'task-1',
        kind: 'Task',
        title: 'Buy groceries',
        startsAt: null,
        endsAt: null,
        dueAt: `${today}T17:00:00Z`,
        ...overrides,
      });
    }

    async function openEdit(
      items: CalendarOccurrence[],
      stubs: Parameters<typeof setup>[0] = {},
      title = items[0].title,
    ) {
      const result = await setup({
        ...stubs,
        calendars: {
          listOccurrencesInRange: vi.fn(async () => items),
          ...stubs.calendars,
        },
      });
      await settle(result.fixture);
      findButtonByText(row(result.fixture.nativeElement as HTMLElement, title)!, 'Edit')!.click();
      await settle(result.fixture);
      return result;
    }

    async function openList(items: CalendarOccurrence[]) {
      const result = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => items) },
      });
      await settle(result.fixture);
      return result;
    }

    function saveDisabled(fixture: ComponentFixture<unknown>): boolean {
      return findButtonByText(editForm(fixture), 'Save')!.disabled;
    }

    async function submitEdit(fixture: ComponentFixture<unknown>): Promise<void> {
      editForm(fixture).dispatchEvent(new Event('submit'));
      await settle(fixture);
    }

    it('keeps Save disabled when the colour is only spaces', async () => {
      const { fixture } = await openEdit([eventItem({ color: '   ' })]);

      expect(saveDisabled(fixture)).toBe(true);
    });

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

      it.each(cases)('$kind, $change: Save enabled is $enabled', async (spec) => {
        const { fixture } = await openEdit([spec.kind === 'Event' ? eventItem() : taskItem()]);

        if (spec.label !== undefined) {
          const form = editForm(fixture);
          if (spec.value === '') {
            setInputValue(
              form.querySelector<HTMLInputElement>(`input[aria-label="${spec.label}"]`)!,
              '',
            );
          } else {
            emit(fixture, dateHost(form, spec.label), 'valueChange', spec.value);
          }
          await settle(fixture);
        }

        expect(saveDisabled(fixture)).toBe(!spec.enabled);
      });
    });

    it('submits nothing when the title is only spaces', async () => {
      const { fixture, calendars } = await openEdit([eventItem()]);

      setInputValue(
        editForm(fixture).querySelector<HTMLInputElement>('input[name="editTitle"]')!,
        '   ',
      );
      await settle(fixture);
      await submitEdit(fixture);

      expect(calendars.updateItemDetails).not.toHaveBeenCalled();
      expect(calendars.rescheduleItem).not.toHaveBeenCalled();
    });

    it('trims the title, icon and colour before saving the details', async () => {
      const { fixture, calendars } = await openEdit([eventItem({ color: '  #abcdef  ' })]);

      const form = editForm(fixture);
      setInputValue(
        form.querySelector<HTMLInputElement>('input[name="editTitle"]')!,
        '  Dentist checkup  ',
      );
      setInputValue(form.querySelector<HTMLInputElement>('input[name="editIcon"]')!, '  🦷  ');
      await settle(fixture);
      await submitEdit(fixture);

      expect(calendars.updateItemDetails).toHaveBeenCalledWith('cal-1', 'item-1', {
        title: 'Dentist checkup',
        icon: '🦷',
        color: '#abcdef',
      });
    });

    it('reschedules an all-day task with the 00:00 sentinel time', async () => {
      const { fixture, calendars } = await openEdit([taskItem({ isAllDay: true })]);

      await submitEdit(fixture);

      expect(calendars.rescheduleItem).toHaveBeenCalledWith('cal-1', 'task-1', {
        schedule: { kind: 1, dueDate: { date: today, time: '00:00:00' }, isAllDay: true },
      });
    });

    const a = eventItem({ itemId: 'a', title: 'Alpha', isRepeating: true });
    const b = eventItem({ itemId: 'b', title: 'Beta' });

    it('closes a delete prompt on another item when Edit is pressed', async () => {
      // A delete prompt on Beta, then Edit on Alpha.
      const result = await openList([a, b]);
      findButtonByText(
        row(result.fixture.nativeElement as HTMLElement, 'Beta')!,
        'Delete',
      )!.click();
      await settle(result.fixture);
      expect((result.fixture.nativeElement as HTMLElement).textContent).toContain('Delete this?');
      findButtonByText(row(result.fixture.nativeElement as HTMLElement, 'Alpha')!, 'Edit')!.click();
      await settle(result.fixture);
      expect((result.fixture.nativeElement as HTMLElement).textContent).not.toContain(
        'Delete this?',
      );
    });

    it('closes a skip prompt on another item when Edit is pressed', async () => {
      const result = await openList([a, b]);
      findButtonByText(
        row(result.fixture.nativeElement as HTMLElement, 'Alpha')!,
        'Skip day',
      )!.click();
      await settle(result.fixture);
      expect((result.fixture.nativeElement as HTMLElement).textContent).toContain(
        'Skip just this day?',
      );
      findButtonByText(row(result.fixture.nativeElement as HTMLElement, 'Beta')!, 'Edit')!.click();
      await settle(result.fixture);
      expect((result.fixture.nativeElement as HTMLElement).textContent).not.toContain(
        'Skip just this day?',
      );
    });

    it('forgets a failed save when the edit is cancelled and started again', async () => {
      const { fixture } = await openEdit([eventItem()], {
        calendars: { updateItemDetails: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });

      await submitEdit(fixture);
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Unable to update this item.',
      );

      findButtonByText(editForm(fixture), 'Cancel')!.click();
      await settle(fixture);
      findButtonByText(row(fixture.nativeElement as HTMLElement, 'Dentist')!, 'Edit')!.click();
      await settle(fixture);

      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain(
        'Unable to update this item.',
      );
    });

    it('closes the form on Cancel and lists the title again', async () => {
      const { fixture } = await openEdit([eventItem()]);

      findButtonByText(editForm(fixture), 'Cancel')!.click();
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('input[name="editTitle"]')).toBeNull();
      expect(row(compiled, 'Dentist')).toBeTruthy();
    });

    it('moves the end along when the start date moves, and saves both', async () => {
      const { fixture, calendars } = await openEdit([eventItem()]);

      setInputValue(
        editForm(fixture).querySelector<HTMLInputElement>('input[aria-label="Start date"]')!,
        addDays(today, 1),
      );
      await settle(fixture);
      await submitEdit(fixture);

      expect(calendars.rescheduleItem).toHaveBeenCalledWith('cal-1', 'item-1', {
        schedule: {
          kind: 0,
          startsAt: { date: addDays(today, 1), time: '09:00:00' },
          endsAt: { date: addDays(today, 1), time: '10:00:00' },
          isAllDay: false,
        },
      });
    });
  });

  // ----- Create -----

  it('disables the add button until a title is entered, given a valid default calendar/kind/dates', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(findButtonByText(compiled, 'Add to calendar')!.disabled).toBe(true);

    setInputValue(
      compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
      'Piano lesson',
    );
    await settle(fixture);

    expect(
      findButtonByText(fixture.nativeElement as HTMLElement, 'Add to calendar')!.disabled,
    ).toBe(false);
  });

  it('creates a timed event with the exact request the service expects', async () => {
    const { fixture, calendars } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    setInputValue(
      compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
      '  Piano lesson  ',
    );
    await settle(fixture);

    createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
    await settle(fixture);

    expect(calendars.createItem).toHaveBeenCalledWith('cal-1', {
      title: 'Piano lesson',
      icon: null,
      color: '#f43f5e',
      schedule: {
        kind: 0,
        startsAt: { date: today, time: '09:00:00' },
        endsAt: { date: today, time: '10:00:00' },
        isAllDay: false,
      },
      recurrence: null,
      alarms: [],
    });
  });

  it('moves the end along with the start in the create form, keeping the length', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const form = createForm(fixture.nativeElement as HTMLElement);
    const field = (label: string) =>
      form.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;

    setInputValue(field('Start time'), '10:30');
    await settle(fixture);
    expect(field('End time').value).toBe('11:30');
    expect(field('End date').value).toBe(today);

    setInputValue(field('Start date'), addDays(today, 2));
    await settle(fixture);
    expect(field('End date').value).toBe(addDays(today, 2));
    expect(field('End time').value).toBe('11:30');

    // Changing the end on its own leaves the start where it is.
    setInputValue(field('End time'), '12:00');
    await settle(fixture);
    expect(field('Start time').value).toBe('10:30');
    expect(field('Start date').value).toBe(addDays(today, 2));
  });

  it('creates an all-day task assigned to a member, with a null time sentinel and the picked assignee', async () => {
    const members: AssignableMember[] = [
      { userId: 'child-1', givenName: 'Sam', familyName: 'Kid' },
    ];
    const { fixture, calendars } = await setup({
      calendars: { listAssignableMembers: vi.fn(async () => members) },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Task')!.click(); // app-segmented-control kind picker
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    setInputValue(
      compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
      'Take out trash',
    );
    findToggle(compiled).click(); // all-day on
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    const assigneeSelect = compiled.querySelector<HTMLSelectElement>(
      'select[name="itemAssignee"]',
    )!;
    selectValue(assigneeSelect, 'child-1');
    await settle(fixture);

    createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
    await settle(fixture);

    expect(calendars.createItem).toHaveBeenCalledWith('cal-1', {
      title: 'Take out trash',
      icon: null,
      color: '#f43f5e',
      schedule: {
        kind: 1,
        dueDate: { date: today, time: '00:00:00' },
        isAllDay: true,
        assignedTo: 'child-1',
      },
      recurrence: null,
      alarms: [],
    });
  });

  it('creates a recurring event with the selected frequency and default interval', async () => {
    const { fixture, calendars } = await setup();
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    setInputValue(
      compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
      'Trash day',
    );
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    const repeatSelect = compiled.querySelector<HTMLSelectElement>('select[name="itemRepeat"]')!;
    selectByIndex(repeatSelect, 2); // none(0), daily(1), weekly(2)
    await settle(fixture);

    createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
    await settle(fixture);

    expect(calendars.createItem).toHaveBeenCalledWith(
      'cal-1',
      expect.objectContaining({
        recurrence: { frequency: 'Weekly', intervalCount: 1, until: null, weekdays: null },
      }),
    );
  });

  describe('list actions and list errors', () => {
    const TASK_ERROR = 'Unable to update this task.';
    const DELETE_ERROR = 'Unable to delete this item.';
    const SKIP_ERROR = 'Unable to skip this day.';

    // T: a task due today whose completion fails. R: a repeating event. K: a skipped repeating event.
    function taskT() {
      return occurrence({
        itemId: 'task-t',
        kind: 'Task',
        title: 'Buy milk',
        startsAt: null,
        endsAt: null,
        dueAt: `${today}T09:00:00Z`,
      });
    }
    function eventR(overrides: Partial<FlatOccurrence<CalendarOccurrence>> = {}) {
      return occurrence({
        itemId: 'event-r',
        title: 'Football',
        isRepeating: true,
        ...overrides,
      });
    }
    function eventK() {
      return occurrence({
        itemId: 'event-k',
        title: 'Yoga',
        isRepeating: true,
        isSkipped: true,
      });
    }

    async function openList(
      items: CalendarOccurrence[],
      calendars: Partial<CalendarsService> = {},
    ) {
      const result = await setup({
        calendars: {
          listOccurrencesInRange: vi.fn(async () => items),
          setTaskCompletion: vi.fn(async () => Promise.reject(new Error('boom'))),
          ...calendars,
        },
      });
      await settle(result.fixture);
      return result;
    }

    const host = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
    const text = (fixture: ComponentFixture<unknown>) => host(fixture).textContent ?? '';

    async function click(
      fixture: ComponentFixture<unknown>,
      label: string,
      inRow?: string,
    ): Promise<void> {
      const scope = inRow ? row(host(fixture), inRow)! : host(fixture);
      findButtonByText(scope, label)!.click();
      await settle(fixture);
    }

    async function failTaskT(fixture: ComponentFixture<unknown>): Promise<void> {
      findToggle(row(host(fixture), 'Buy milk')!).click();
      await settle(fixture);
      expect(text(fixture)).toContain(TASK_ERROR);
    }

    const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;
    const buttonCount = (fixture: ComponentFixture<unknown>, label: string) =>
      Array.from(host(fixture).querySelectorAll('button')).filter(
        (button) => button.textContent?.trim() === label,
      ).length;

    it('sends no completion for a task due tomorrow, even when the toggle emits checked', async () => {
      const task = occurrence({
        itemId: 'task-t',
        kind: 'Task',
        title: 'Buy milk',
        startsAt: null,
        endsAt: null,
        dueAt: `${addDays(today, 1)}T09:00:00Z`,
      });
      const { fixture, calendars } = await openList([task]);

      const toggleHost = findToggle(host(fixture)).closest('app-toggle')!;
      emit(fixture, toggleHost, 'checkedChange', true);
      await settle(fixture);

      expect(calendars.setTaskCompletion).not.toHaveBeenCalled();
    });

    const actions: [string, (fixture: ComponentFixture<unknown>) => Promise<void>][] = [
      ['switching view', (f) => click(f, 'Day')],
      ['Today', (f) => click(f, 'Today')],
      ['Next week', (f) => click(f, 'Next week')],
      ['asking to delete', (f) => click(f, 'Delete', 'Football')],
      ['asking to skip', (f) => click(f, 'Skip day', 'Football')],
      ['restoring a day', (f) => click(f, 'Restore', 'Yoga')],
      ['starting an edit', (f) => click(f, 'Edit', 'Football')],
    ];

    it.each(actions)('clears a task error when %s', async (_name, act) => {
      const { fixture } = await openList([taskT(), eventR(), eventK()]);
      await failTaskT(fixture);

      await act(fixture);

      expect(text(fixture)).not.toContain(TASK_ERROR);
    });

    it('clears a task error when a delete is confirmed', async () => {
      const { fixture } = await openList([taskT(), eventR(), eventK()]);
      await click(fixture, 'Delete', 'Football');
      await failTaskT(fixture);

      await click(fixture, 'Confirm', 'Football');

      expect(text(fixture)).not.toContain(TASK_ERROR);
    });

    it('clears a task error when an event is created and the week reloads', async () => {
      const { fixture, calendars } = await openList([taskT(), eventR(), eventK()]);
      await failTaskT(fixture);

      setInputValue(
        host(fixture).querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
        'Piano',
      );
      await settle(fixture);
      createForm(host(fixture)).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.createItem).toHaveBeenCalledTimes(1);
      expect(text(fixture)).not.toContain(TASK_ERROR);
    });

    it('clears a task error that arrived in Month view when a day is picked', async () => {
      freezeToday(2026, 10, 13);
      const task = occurrence({
        itemId: 'task-t',
        kind: 'Task',
        title: 'Buy milk',
        startsAt: null,
        endsAt: null,
        dueAt: '2026-11-13T09:00:00Z',
      });
      const completion = deferred<never>();
      const { fixture } = await openList([task], {
        setTaskCompletion: vi.fn(() => completion.promise),
      });

      findToggle(row(host(fixture), 'Buy milk')!).click();
      await settle(fixture);
      await click(fixture, 'Month');
      completion.reject(new Error('boom'));
      await settle(fixture);
      expect(host(fixture).querySelector('app-month-grid')).toBeTruthy();
      expect(text(fixture)).toContain(TASK_ERROR);

      monthCell(host(fixture), '13')!.click();
      await settle(fixture);

      expect(text(fixture)).not.toContain(TASK_ERROR);
    });

    it.each([
      ['task', TASK_ERROR, async (fixture: ComponentFixture<unknown>) => failTaskT(fixture), {}],
      [
        'delete',
        DELETE_ERROR,
        async (fixture: ComponentFixture<unknown>) => {
          await click(fixture, 'Delete', 'Football');
          await click(fixture, 'Confirm', 'Football');
        },
        { deleteItem: vi.fn(async () => Promise.reject(new Error('boom'))) },
      ],
      [
        'skip',
        SKIP_ERROR,
        async (fixture: ComponentFixture<unknown>) => {
          await click(fixture, 'Skip day', 'Football');
          await click(fixture, 'Skip', 'Football');
        },
        { setOccurrenceSkip: vi.fn(async () => Promise.reject(new Error('boom'))) },
      ],
    ])('clears the %s error with Today', async (_name, message, cause, calendars) => {
      const { fixture } = await openList([taskT(), eventR(), eventK()], calendars);
      await cause(fixture);
      expect(text(fixture)).toContain(message);

      await click(fixture, 'Today');

      expect(text(fixture)).not.toContain(message);
    });

    describe('closing the other prompts', () => {
      it('closes the edit form of another item when Delete is pressed', async () => {
        const { fixture } = await openList([taskT(), eventR()]);
        await click(fixture, 'Edit', 'Football');
        expect(host(fixture).querySelector('input[name="editTitle"]')).not.toBeNull();

        await click(fixture, 'Delete', 'Buy milk');

        expect(host(fixture).querySelector('input[name="editTitle"]')).toBeNull();
      });

      it('closes a skip prompt when Delete is pressed on another item', async () => {
        const { fixture } = await openList([taskT(), eventR()]);
        await click(fixture, 'Skip day', 'Football');
        expect(text(fixture)).toContain('Skip just this day?');

        await click(fixture, 'Delete', 'Buy milk');

        expect(text(fixture)).not.toContain('Skip just this day?');
      });

      it('closes the edit form of another item when Skip day is pressed', async () => {
        const { fixture } = await openList([taskT(), eventR()]);
        await click(fixture, 'Edit', 'Buy milk');
        expect(host(fixture).querySelector('input[name="editTitle"]')).not.toBeNull();

        await click(fixture, 'Skip day', 'Football');

        expect(host(fixture).querySelector('input[name="editTitle"]')).toBeNull();
      });

      it('closes a delete prompt when Skip day is pressed on another item', async () => {
        const { fixture } = await openList([taskT(), eventR()]);
        await click(fixture, 'Delete', 'Buy milk');
        expect(text(fixture)).toContain('Delete this?');

        await click(fixture, 'Skip day', 'Football');

        expect(text(fixture)).not.toContain('Delete this?');
      });
    });

    describe('skipping a repeating item', () => {
      const tomorrow = () => addDays(today, 1);
      const repeating = () => [
        eventR(),
        eventR({ startsAt: `${tomorrow()}T09:00:00Z`, endsAt: `${tomorrow()}T10:00:00Z` }),
      ];

      it('asks to skip only the day of the row it was pressed on', async () => {
        const { fixture } = await openList(repeating());

        await click(fixture, 'Skip day', 'Football');

        expect(count(text(fixture), 'Skip just this day?')).toBe(1);
      });

      it('leaves the other days of the item, and other items, untouched', async () => {
        const once = occurrence({ itemId: 'once', title: 'Dentist' });
        const { fixture } = await openList([...repeating(), once]);

        await click(fixture, 'Skip day', 'Football');
        await click(fixture, 'Skip', 'Football');

        expect(buttonCount(fixture, 'Restore')).toBe(1);
        expect(buttonCount(fixture, 'Skip day')).toBe(1);
        expect(count(text(fixture), 'Skipped')).toBe(1);
        expect(row(host(fixture), 'Dentist')).toBeTruthy();
      });

      it('closes the prompt after a skip, so restoring does not bring it back', async () => {
        const { fixture } = await openList([eventR()]);

        await click(fixture, 'Skip day', 'Football');
        await click(fixture, 'Skip', 'Football');
        await click(fixture, 'Restore', 'Football');

        expect(text(fixture)).not.toContain('Skip just this day?');
        expect(buttonCount(fixture, 'Skip day')).toBe(1);
      });

      it('shows the restore error when restoring a skipped day fails', async () => {
        const { fixture } = await openList([eventK()], {
          setOccurrenceSkip: vi.fn(async () => Promise.reject(new Error('boom'))),
        });

        await click(fixture, 'Restore', 'Yoga');

        expect(text(fixture)).toContain('Unable to restore this day.');
      });
    });

    describe('deleting', () => {
      it('keeps the other items listed after one is deleted', async () => {
        const alpha = occurrence({ itemId: 'alpha', title: 'Alpha' });
        const beta = occurrence({ itemId: 'beta', title: 'Beta' });
        const { fixture } = await openList([alpha, beta]);

        await click(fixture, 'Delete', 'Alpha');
        await click(fixture, 'Confirm', 'Alpha');

        expect(row(host(fixture), 'Alpha')).toBeUndefined();
        expect(row(host(fixture), 'Beta')).toBeTruthy();
      });

      it('closes the prompt when the delete finishes after the week changed', async () => {
        const removal = deferred<undefined>();
        const { fixture } = await openList([], {
          listOccurrencesInRange: vi.fn(async (from: string) => [
            eventR({ startsAt: `${from}T09:00:00Z`, endsAt: `${from}T10:00:00Z` }),
          ]),
          deleteItem: vi.fn(() => removal.promise),
        });

        await click(fixture, 'Delete', 'Football');
        await click(fixture, 'Confirm', 'Football');
        await click(fixture, 'Next week');
        removal.resolve(undefined);
        await settle(fixture);

        expect(row(host(fixture), 'Football')).toBeTruthy();
        expect(findButtonByText(row(host(fixture), 'Football')!, 'Delete')).toBeTruthy();
        expect(text(fixture)).not.toContain('Delete every day of this?');
      });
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

  it('resets the form and reloads the week after a successful create', async () => {
    const { fixture, calendars } = await setup();
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    const titleInput = compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!;
    setInputValue(titleInput, 'Piano lesson');
    await settle(fixture);

    createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!.value).toBe('');
    expect(calendars.listOccurrencesInRange).toHaveBeenCalledTimes(2);
  });

  it('shows a create error and does not reset the form or reload when creation fails', async () => {
    const { fixture, calendars } = await setup({
      calendars: { createItem: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    const titleInput = compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!;
    setInputValue(titleInput, 'Piano lesson');
    await settle(fixture);

    createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain(
      'Unable to create this event. Check the details and try again.',
    );
    expect(compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!.value).toBe(
      'Piano lesson',
    );
    expect(calendars.listOccurrencesInRange).toHaveBeenCalledTimes(1);
  });

  it('disables the add button while a create is in flight, and clears `creating` once it settles', async () => {
    let resolveCreate!: () => void;
    const createItem = vi.fn(
      () =>
        new Promise<never>((resolve) => {
          resolveCreate = resolve as () => void;
        }),
    );
    const { fixture } = await setup({ calendars: { createItem } });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    setInputValue(
      compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
      'Piano lesson',
    );
    await settle(fixture);

    createForm(fixture.nativeElement as HTMLElement).dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    compiled = fixture.nativeElement as HTMLElement;
    // Disabled while creating() is true, independent of canSubmit() (the title is still filled in).
    expect(findButtonByText(compiled, 'Add to calendar')!.disabled).toBe(true);

    resolveCreate();
    await settle(fixture);

    // A successful create resets the form (title clears), which alone makes canSubmit() false --
    // so re-type a title to isolate whether `creating` itself was actually cleared in `finally`.
    compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!.value).toBe('');
    setInputValue(
      compiled.querySelector<HTMLInputElement>('input[name="itemTitle"]')!,
      'Ballet class',
    );
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    expect(findButtonByText(compiled, 'Add to calendar')!.disabled).toBe(false);
  });

  // ----- Eligible calendars (create-permission gating) -----

  it('hides the create form and shows a message when no calendar is eligible for new items', async () => {
    const { fixture } = await setup({
      calendars: { listMyCalendars: vi.fn(async () => [calendarSummary({ role: 'Viewer' })]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain(
      'You need a calendar you can add to. Create one from Calendars in Settings.',
    );
    expect(compiled.querySelector('input[name="itemTitle"]')).toBeNull();
  });

  it('still shows edit/delete controls for an occurrence on a viewer-only calendar (enforcement is left to the backend)', async () => {
    // MAX_CONTRIBUTE_ROLE only gates eligibleCalendars (the create form's calendar picker) -- the
    // agenda list itself renders Edit/Delete for every occurrence regardless of the viewing
    // guardian's role on that occurrence's calendar, relying on the backend (CalendarAuthorization)
    // to reject a contribute action the caller isn't actually allowed to make.
    const viewerOnly = calendarSummary({ id: 'cal-2', role: 'Viewer', name: 'Viewer cal' });
    const item = occurrence({
      itemId: 'item-1',
      title: 'Someone else’s event',
      calendarId: 'cal-2',
      calendarName: 'Viewer cal',
    });

    const { fixture } = await setup({
      calendars: {
        listMyCalendars: vi.fn(async () => [viewerOnly]),
        listOccurrencesInRange: vi.fn(async () => [item]),
      },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(findButtonByText(compiled, 'Edit')).toBeTruthy();
    expect(findButtonByText(compiled, 'Delete')).toBeTruthy();
  });

  // ----- Assignee name resolution -----

  it('resolves and displays the assignee name for a task once assignable members load', async () => {
    const task = occurrence({
      itemId: 'task-1',
      kind: 'Task',
      title: 'Take out trash',
      startsAt: null,
      endsAt: null,
      dueAt: `${today}T09:00:00Z`,
      assignedTo: 'child-1',
    });
    const members: AssignableMember[] = [
      { userId: 'child-1', givenName: 'Sam', familyName: 'Kid' },
    ];

    const { fixture } = await setup({
      calendars: {
        listOccurrencesInRange: vi.fn(async () => [task]),
        listAssignableMembers: vi.fn(async () => members),
      },
    });
    await settle(fixture);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Sam Kid');
  });

  // ----- View modes -----

  it('defaults to Week, requesting the same range as before this feature existed', async () => {
    const { fixture, calendars } = await setup();
    await settle(fixture);

    expect(calendars.listOccurrencesInRange).toHaveBeenCalledWith(today, addDays(today, 6), true);
  });

  it('switching to Day requests just the anchor date, and Previous/Next day shift by one day', async () => {
    const { fixture, calendars } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Day')!.click();
    await settle(fixture);
    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(today, today, true);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Next day')!.click();
    await settle(fixture);
    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      addDays(today, 1),
      addDays(today, 1),
      true,
    );

    findButtonByText(fixture.nativeElement as HTMLElement, 'Previous day')!.click();
    await settle(fixture);
    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(today, today, true);
  });

  it("switching to Work week requests Monday through Friday of the anchor's week", async () => {
    // 2024-06-20 is a Thursday -- its Monday is 2024-06-17, its Friday 2024-06-21.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2024, 5, 20));
    const thursday = todayIsoDate();
    const { fixture, calendars } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Work week')!.click();
    await settle(fixture);

    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      '2024-06-17',
      '2024-06-21',
      true,
    );

    findButtonByText(fixture.nativeElement as HTMLElement, 'Next week')!.click();
    await settle(fixture);
    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      '2024-06-24',
      '2024-06-28',
      true,
    );

    expect(thursday).toBe('2024-06-20');
  });

  it('switching to Month requests the full Monday-start grid, including padding days from adjacent months', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2024, 5, 15)); // June 2024: 1st is a Saturday, 30th a Sunday
    const { fixture, calendars } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Month')!.click();
    await settle(fixture);

    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      '2024-05-27',
      '2024-06-30',
      true,
    );

    findButtonByText(fixture.nativeElement as HTMLElement, 'Next month')!.click();
    await settle(fixture);
    // July 2024: 1st is a Monday, 31st a Wednesday -- grid still pads out to a full last week.
    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      '2024-07-01',
      '2024-08-04',
      true,
    );
  });

  it('renders the month grid instead of the day list while in Month view', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2024, 5, 15));
    const { fixture } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Month')!.click();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-month-grid')).toBeTruthy();
  });

  it('heads the month grid Mon-Sun and mutes the padding days from adjacent months', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2024, 5, 15)); // June 2024's grid starts on Monday May 27
    const { fixture } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Month')!.click();
    await settle(fixture);

    const grid = (fixture.nativeElement as HTMLElement).querySelector('app-month-grid')!;
    const headers = Array.from(grid.querySelectorAll('.grid > div')).map((cell) =>
      cell.textContent?.trim(),
    );
    expect(headers).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

    const padding = findButtonByText(grid as HTMLElement, '27')!;
    const inMonth = findButtonByText(grid as HTMLElement, '10')!;
    expect(padding.classList).toContain('text-slate-400');
    expect(inMonth.classList).not.toContain('text-slate-400');
  });

  it('labels each day of the week view with its short weekday, month and day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2024, 5, 15));
    const at = (date: string) =>
      occurrence({ itemId: date, startsAt: `${date}T09:00:00Z`, endsAt: `${date}T10:00:00Z` });
    const { fixture } = await setup({
      calendars: {
        listOccurrencesInRange: vi.fn(async () => [at('2024-06-15'), at('2024-06-21')]),
      },
    });
    await settle(fixture);

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Sat, Jun 15');
    expect(text).toContain('Fri, Jun 21');
  });

  it('offers Event and Task as the kinds of a new item', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(findButtonByText(compiled, 'Event')).toBeDefined();
    expect(findButtonByText(compiled, 'Task')).toBeDefined();
  });

  it('"Today" jumps the anchor back to today without changing the current view mode', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2024, 5, 15));
    const { fixture, calendars } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Day')!.click();
    await settle(fixture);
    findButtonByText(fixture.nativeElement as HTMLElement, 'Next day')!.click();
    await settle(fixture);
    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      '2024-06-16',
      '2024-06-16',
      true,
    );

    findButtonByText(fixture.nativeElement as HTMLElement, 'Today')!.click();
    await settle(fixture);
    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      '2024-06-15',
      '2024-06-15',
      true,
    );
  });

  it('selecting a day in the month grid switches to Day view for that date', async () => {
    // June 2024's grid pads with May 27-31 only (June 30 is already a Sunday, so no trailing
    // padding) -- "10" is therefore an unambiguous day-of-month label to click on.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2024, 5, 15));
    const { fixture, calendars } = await setup();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, 'Month')!.click();
    await settle(fixture);

    findButtonByText(fixture.nativeElement as HTMLElement, '10')!.click();
    await settle(fixture);

    // Back to a day-list render (no more app-month-grid), and the fetch range narrows to that day.
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-month-grid')).toBeNull();
    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
      '2024-06-10',
      '2024-06-10',
      true,
    );
  });

  // ----- Views, navigation, calendars and members (W2 of #96) -----

  describe('view and period in the URL', () => {
    function urlParams(): { view: string | null; date: string | null } {
      const params = TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams;
      return { view: params['view'] ?? null, date: params['date'] ?? null };
    }

    it('starts from a bare URL on the week view and today, and writes both to the URL', async () => {
      freezeToday(2026, 10, 13);
      const { fixture, calendars } = await setup();
      await settle(fixture);

      expect(viewTitle(fixture.nativeElement as HTMLElement)).toBe('This week');
      expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
        '2026-11-13',
        '2026-11-19',
        true,
      );
      expect(urlParams()).toEqual({ view: 'week', date: '2026-11-13' });
    });

    it('starts from a valid view and date in the URL', async () => {
      freezeToday(2026, 10, 13);
      const { fixture, calendars } = await setup({ url: '/?view=workweek&date=2026-03-04' });
      await settle(fixture);

      expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
        '2026-03-02',
        '2026-03-06',
        true,
      );
      expect(urlParams()).toEqual({ view: 'workweek', date: '2026-03-04' });
    });

    it('falls back to the week view for an invalid view and keeps a valid date', async () => {
      freezeToday(2026, 10, 13);
      const { fixture, calendars } = await setup({ url: '/?view=year&date=2026-03-04' });
      await settle(fixture);

      expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
        '2026-03-04',
        '2026-03-10',
        true,
      );
      expect(urlParams()).toEqual({ view: 'week', date: '2026-03-04' });
    });

    it('falls back to today for an invalid date (2026-02-31) and keeps a valid view', async () => {
      freezeToday(2026, 10, 13);
      const { fixture, calendars } = await setup({ url: '/?view=day&date=2026-02-31' });
      await settle(fixture);

      expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
        '2026-11-13',
        '2026-11-13',
        true,
      );
      expect(urlParams()).toEqual({ view: 'day', date: '2026-11-13' });
    });

    it('writes the URL on a view change, Today, previous, next and a month day drill-in', async () => {
      freezeToday(2026, 10, 13);
      const { fixture } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, 'Next week')!.click();
      await settle(fixture);
      expect(urlParams()).toEqual({ view: 'week', date: '2026-11-20' });

      findButtonByText(compiled, 'Previous week')!.click();
      findButtonByText(compiled, 'Previous week')!.click();
      await settle(fixture);
      expect(urlParams()).toEqual({ view: 'week', date: '2026-11-06' });

      findButtonByText(compiled, 'Today')!.click();
      await settle(fixture);
      expect(urlParams()).toEqual({ view: 'week', date: '2026-11-13' });

      findButtonByText(compiled, 'Work week')!.click();
      await settle(fixture);
      expect(urlParams()).toEqual({ view: 'workweek', date: '2026-11-13' });

      findButtonByText(compiled, 'Month')!.click();
      await settle(fixture);
      expect(urlParams()).toEqual({ view: 'month', date: '2026-11-13' });

      monthCell(compiled, '20')!.click();
      await settle(fixture);
      expect(urlParams()).toEqual({ view: 'day', date: '2026-11-20' });
    });

    it('replaces the history entry instead of adding one per change', async () => {
      freezeToday(2026, 10, 13);
      const { fixture } = await setup();
      await settle(fixture);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

      findButtonByText(fixture.nativeElement as HTMLElement, 'Next week')!.click();
      await settle(fixture);

      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate.mock.calls[0][1]).toMatchObject({
        replaceUrl: true,
        queryParams: { view: 'week', date: '2026-11-20' },
      });
    });

    it('does not navigate again when the URL already holds the state, and does not loop', async () => {
      freezeToday(2026, 10, 13);
      const { fixture } = await setup({ url: '/?view=week&date=2026-11-13' });
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
      await settle(fixture);

      expect(navigate).not.toHaveBeenCalled();
    });

    it('does not follow later URL changes', async () => {
      freezeToday(2026, 10, 13);
      const { fixture } = await setup();
      await settle(fixture);

      await TestBed.inject(Router).navigateByUrl('/?view=month&date=2026-01-05');
      await settle(fixture);

      expect(viewTitle(fixture.nativeElement as HTMLElement)).toBe('This week');
    });
  });

  describe('view titles and navigation', () => {
    function viewSwitches(compiled: HTMLElement): string[] {
      return Array.from(
        compiled
          .querySelector('h3')!
          .nextElementSibling!.querySelector('div')!
          .querySelectorAll('button'),
      ).map((button) => button.textContent!.trim());
    }

    it('titles each view and labels its previous and next buttons', async () => {
      freezeToday(2026, 10, 13); // Friday
      const { fixture, calendars } = await setup();
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(viewSwitches(compiled)).toEqual(['Day', 'Work week', 'Week', 'Month']);

      // Week is the default.
      expect(viewTitle(compiled)).toBe('This week');
      expect(findButtonByText(compiled, 'Previous week')).toBeDefined();
      expect(findButtonByText(compiled, 'Next week')).toBeDefined();

      findButtonByText(compiled, 'Day')!.click();
      await settle(fixture);
      expect(viewTitle(compiled)).toBe('Friday, November 13');
      expect(findButtonByText(compiled, 'Previous day')).toBeDefined();
      expect(findButtonByText(compiled, 'Next day')).toBeDefined();

      findButtonByText(compiled, 'Work week')!.click();
      await settle(fixture);
      expect(viewTitle(compiled)).toBe('Work week');
      expect(findButtonByText(compiled, 'Previous week')).toBeDefined();
      expect(findButtonByText(compiled, 'Next week')).toBeDefined();

      findButtonByText(compiled, 'Next week')!.click();
      await settle(fixture);
      expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
        '2026-11-16',
        '2026-11-20',
        true,
      );
      findButtonByText(compiled, 'Previous week')!.click();
      await settle(fixture);
      expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
        '2026-11-09',
        '2026-11-13',
        true,
      );

      findButtonByText(compiled, 'Month')!.click();
      await settle(fixture);
      expect(viewTitle(compiled)).toBe('November 2026');
      expect(findButtonByText(compiled, 'Previous month')).toBeDefined();
      expect(findButtonByText(compiled, 'Next month')).toBeDefined();

      // The tab strip is the last button group's sibling: Week is clicked by its own label.
      Array.from(compiled.querySelector('h3')!.nextElementSibling!.querySelectorAll('button'))
        .find((button) => button.textContent!.trim() === 'Week')!
        .click();
      await settle(fixture);
      expect(viewTitle(compiled)).toBe('This week');
    });

    it('refetches only when the range changes, not when the language does', async () => {
      freezeToday(2026, 10, 13);
      const { fixture, calendars } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, 'Day')!.click();
      await settle(fixture);
      expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
        '2026-11-13',
        '2026-11-13',
        true,
      );

      findButtonByText(compiled, 'Work week')!.click();
      await settle(fixture);
      expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith(
        '2026-11-09',
        '2026-11-13',
        true,
      );
      expect(viewTitle(compiled)).toBe('Work week');

      const callsBefore = vi.mocked(calendars.listOccurrencesInRange!).mock.calls.length;
      await TestBed.inject(TranslationService).setLanguage('da');
      await settle(fixture);
      expect(viewTitle(compiled)).toBe('Arbejdsuge');
      expect(vi.mocked(calendars.listOccurrencesInRange!).mock.calls.length).toBe(callsBefore);
    });

    it('keeps a skipped item off the month grid until its day is opened', async () => {
      freezeToday(2026, 10, 13);
      const at = (overrides: Partial<FlatOccurrence<CalendarOccurrence>>) =>
        occurrence({
          startsAt: '2026-11-10T09:00:00Z',
          endsAt: '2026-11-10T10:00:00Z',
          ...overrides,
        });
      const football = at({
        itemId: 'football',
        title: 'Football',
        isRepeating: true,
        isSkipped: true,
      });
      const piano = at({ itemId: 'piano', title: 'Piano' });
      const { fixture } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => [football, piano]) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Month')!.click();
      await settle(fixture);

      const cell = monthCell(compiled, '10')!;
      expect(cell.textContent).toContain('Piano');
      expect(cell.textContent).not.toContain('Football');

      cell.click();
      await settle(fixture);

      expect(viewTitle(compiled)).toBe('Tuesday, November 10');
      expect(row(compiled, 'Piano')).toBeDefined();
      const footballRow = row(compiled, 'Football')!;
      expect(footballRow.textContent).toContain('Skipped');
      expect(findButtonByText(footballRow, 'Restore')).toBeDefined();
    });
  });

  describe('calendars and members', () => {
    function task(overrides: Partial<FlatOccurrence<CalendarOccurrence>> = {}): CalendarOccurrence {
      return occurrence({
        itemId: 'task-1',
        kind: 'Task',
        title: 'Take out trash',
        startsAt: null,
        endsAt: null,
        dueAt: `${today}T09:00:00Z`,
        ...overrides,
      });
    }

    it('shows the selected calendar icon as the create form icon placeholder, and 📅 for an unknown calendar when editing', async () => {
      const home = calendarSummary({ id: 'cal-1', name: 'Home', icon: '🏠' });
      const school = calendarSummary({ id: 'cal-2', name: 'School', icon: '🏫' });
      const stray = occurrence({ itemId: 'stray', title: 'Stray', calendarId: 'cal-9' });
      const { fixture } = await setup({
        calendars: {
          listMyCalendars: vi.fn(async () => [home, school]),
          listOccurrencesInRange: vi.fn(async () => [stray]),
        },
      });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      const placeholder = () =>
        (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
          'input[name="itemIcon"]',
        )!.placeholder;
      expect(placeholder()).toBe('🏠');

      selectValue(
        compiled.querySelector<HTMLSelectElement>('select[name="itemCalendar"]')!,
        'cal-2',
      );
      await settle(fixture);
      expect(placeholder()).toBe('🏫');

      findButtonByText(compiled, 'Edit')!.click();
      await settle(fixture);
      compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector<HTMLInputElement>('input[name="editIcon"]')!.placeholder).toBe(
        '📅',
      );
    });

    it('does not look up assignable members while no calendar can take new items', async () => {
      const { fixture, calendars } = await setup({
        calendars: { listMyCalendars: vi.fn(async () => [calendarSummary({ role: 'Viewer' })]) },
      });
      await settle(fixture);

      expect(calendars.listAssignableMembers).not.toHaveBeenCalled();
    });

    it('shows a member with no family name without a trailing space', async () => {
      const members: AssignableMember[] = [
        { userId: 'child-1', givenName: 'Emil', familyName: '' },
      ];
      const { fixture } = await setup({
        calendars: {
          listOccurrencesInRange: vi.fn(async () => [task({ assignedTo: 'child-1' })]),
          listAssignableMembers: vi.fn(async () => members),
        },
      });
      await settle(fixture);

      const span = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('span')).find(
        (candidate) => candidate.textContent?.startsWith('→'),
      )!;
      expect(span.textContent).toBe('→ Emil');
    });

    it('offers only Nobody as assignee after switching to a calendar whose members fail to load', async () => {
      const home = calendarSummary({ id: 'cal-1', name: 'Home' });
      const school = calendarSummary({ id: 'cal-2', name: 'School' });
      const { fixture } = await setup({
        calendars: {
          listMyCalendars: vi.fn(async () => [home, school]),
          listAssignableMembers: vi.fn(async (calendarId: string) =>
            calendarId === 'cal-1'
              ? [{ userId: 'child-1', givenName: 'Sam', familyName: 'Kid' }]
              : Promise.reject(new Error('boom')),
          ),
        },
      });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      findButtonByText(compiled, 'Task')!.click();
      await settle(fixture);

      const options = () =>
        Array.from(
          (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLOptionElement>(
            'select[name="itemAssignee"] option',
          ),
        ).map((option) => option.textContent!.trim());
      expect(options()).toEqual(['Nobody', 'Sam Kid']);

      compiled = fixture.nativeElement as HTMLElement;
      selectValue(
        compiled.querySelector<HTMLSelectElement>('select[name="itemCalendar"]')!,
        'cal-2',
      );
      await settle(fixture);
      expect(options()).toEqual(['Nobody']);
    });

    it('lists a calendar’s items again after hiding and showing it', async () => {
      const home = calendarSummary({ id: 'cal-1', name: 'Home' });
      const school = calendarSummary({ id: 'cal-2', name: 'School' });
      const homeItem = occurrence({ itemId: 'home-item', title: 'Home item' });
      const { fixture } = await setup({
        calendars: {
          listMyCalendars: vi.fn(async () => [home, school]),
          listOccurrencesInRange: vi.fn(async () => [homeItem]),
        },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      findToggle(compiled, 'Home').click();
      await settle(fixture);
      expect(compiled.textContent).not.toContain('Home item');
      expect(toggleIsChecked(findToggle(compiled, 'Home'))).toBe(false);

      findToggle(compiled, 'Home').click();
      await settle(fixture);
      expect(compiled.textContent).toContain('Home item');
      expect(toggleIsChecked(findToggle(compiled, 'Home'))).toBe(true);
    });
  });

  it('shows no assignee text for a task assigned to a member the guardian cannot resolve', async () => {
    const task = occurrence({
      itemId: 'task-1',
      kind: 'Task',
      title: 'Take out trash',
      startsAt: null,
      endsAt: null,
      dueAt: `${today}T09:00:00Z`,
      assignedTo: 'unknown-user',
    });

    const { fixture } = await setup({
      calendars: { listOccurrencesInRange: vi.fn(async () => [task]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Take out trash');
    expect(compiled.textContent).not.toContain('→');
  });

  // ----- The create form (W3 of #96) -----

  describe('create form', () => {
    const ADD = 'Add to calendar';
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

        await submit(fixture);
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
        expect(field(fixture, 'Start date').value).toBe(today);
        expect(field(fixture, 'End date').value).toBe(today);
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
        await submit(fixture);

        expect(calendars.scheduleTaskFromTemplate).toHaveBeenCalledWith(
          'cal-1',
          expect.objectContaining({
            startDate: addDays(today, 1),
            startTime: '07:30:00',
            assignedTo: 'child-1',
          }),
        );
        expect(field(fixture, 'Due date').value).toBe(today);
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
              dueDate: { date: today, time: '09:00:00' },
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

    it('keeps the picked calendar when the week reloads', async () => {
      const home = calendarSummary();
      const school = calendarSummary({ id: 'cal-2', name: 'School', icon: '🏫' });
      const { fixture, calendars } = await setup({
        calendars: { listMyCalendars: vi.fn(async () => [home, school]) },
      });
      await settle(fixture);

      selectValue(
        page(fixture).querySelector<HTMLSelectElement>('select[name="itemCalendar"]')!,
        'cal-2',
      );
      await settle(fixture);
      await click(fixture, 'Next week');
      expect(calendars.listMyCalendars).toHaveBeenCalledTimes(2);

      await typeTitle(fixture, 'Concert');
      await submit(fixture);

      expect(calendars.createItem).toHaveBeenCalledWith('cal-2', expect.anything());
    });
  });

  // ----- Template-scheduled task runs (grouped rendering + the compound-key fix) -----

  describe('template-scheduled task runs', () => {
    function subtaskOccurrence(
      overrides: Partial<FlatOccurrence<CalendarOccurrence>> = {},
    ): CalendarOccurrence {
      return occurrence({
        itemId: 'run-1',
        kind: 'Task',
        parentTitle: 'Morning routine',
        ...overrides,
      });
    }

    it('renders a 3-subtask run as one block showing the parent title once, with a checkbox per subtask', async () => {
      const subtasks = [
        subtaskOccurrence({
          subtaskId: 'sub-1',
          title: 'Brush teeth',
          startsAt: `${today}T08:00:00Z`,
        }),
        subtaskOccurrence({
          subtaskId: 'sub-2',
          title: 'Get dressed',
          startsAt: `${today}T08:10:00Z`,
        }),
        subtaskOccurrence({
          subtaskId: 'sub-3',
          title: 'Eat breakfast',
          startsAt: `${today}T08:20:00Z`,
        }),
      ];

      const { fixture } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => subtasks) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      // The parent title renders exactly once (the block header), not once per subtask.
      expect(compiled.textContent?.match(/Morning routine/g)?.length).toBe(1);
      expect(compiled.textContent).toContain('Brush teeth');
      expect(compiled.textContent).toContain('Get dressed');
      expect(compiled.textContent).toContain('Eat breakfast');
      // Scoped to the run's own subtask list -- the create form below also renders an unrelated
      // "all day" toggle that would otherwise inflate this count.
      expect(compiled.querySelectorAll('ul.ml-4 button[role="switch"]')).toHaveLength(3);
    });

    it('completing one subtask of a 3-subtask run does not flip the other subtasks (the compound-key fix)', async () => {
      const subtasks = [
        subtaskOccurrence({
          subtaskId: 'sub-1',
          title: 'Brush teeth',
          startsAt: `${today}T08:00:00Z`,
        }),
        subtaskOccurrence({
          subtaskId: 'sub-2',
          title: 'Get dressed',
          startsAt: `${today}T08:10:00Z`,
        }),
        subtaskOccurrence({
          subtaskId: 'sub-3',
          title: 'Eat breakfast',
          startsAt: `${today}T08:20:00Z`,
        }),
      ];

      const { fixture, calendars } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => subtasks) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      const toggles = Array.from(
        compiled.querySelectorAll<HTMLButtonElement>('ul.ml-4 button[role="switch"]'),
      );
      expect(toggles).toHaveLength(3);
      expect(toggles.every((toggle) => !toggleIsChecked(toggle))).toBe(true);

      // Toggle only the first subtask.
      toggles[0].click();
      await settle(fixture);

      expect(calendars.setTaskCompletion).toHaveBeenCalledWith(
        'cal-1',
        'run-1',
        today,
        true,
        'sub-1',
      );

      const afterToggle = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
          'ul.ml-4 button[role="switch"]',
        ),
      );
      expect(toggleIsChecked(afterToggle[0])).toBe(true);
      // The sibling subtasks must remain unchecked -- without the compound (itemId + subtaskId)
      // key, every occurrence sharing itemId "run-1" would have been optimistically flipped too.
      expect(toggleIsChecked(afterToggle[1])).toBe(false);
      expect(toggleIsChecked(afterToggle[2])).toBe(false);
    });

    it('can delete a template-scheduled run from its grouped block, same confirm flow as a plain item', async () => {
      const subtasks = [
        subtaskOccurrence({
          subtaskId: 'sub-1',
          title: 'Brush teeth',
          startsAt: `${today}T08:00:00Z`,
          calendarId: 'cal-1',
        }),
        subtaskOccurrence({
          subtaskId: 'sub-2',
          title: 'Get dressed',
          startsAt: `${today}T08:10:00Z`,
          calendarId: 'cal-1',
        }),
      ];

      const { fixture, calendars } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => subtasks) },
      });
      await settle(fixture);

      let compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Morning routine');
      findButtonByText(compiled, 'Delete')!.click();
      await settle(fixture);

      compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Delete this?');
      findButtonByText(compiled, 'Confirm')!.click();
      await settle(fixture);

      // Deleting a run targets the whole scheduled item (run-1) by its itemId/calendarId --
      // never a single subtask -- exactly like deleting a plain occurrence.
      expect(calendars.deleteItem).toHaveBeenCalledWith('cal-1', 'run-1');
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Morning routine');
    });
  });

  // ----- Template-mode task creation -----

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
      expect(findButtonByText(compiled, 'Add to calendar')!.disabled).toBe(true);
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

  // ----- Template library follows the selected assignee -----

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

  it('offers no "From template" source and loads no templates while the task library is off', async () => {
    disableFeatures('taskLibrary');
    const members: AssignableMember[] = [
      { userId: 'child-1', givenName: 'Sam', familyName: 'Kid' },
    ];
    const { fixture, taskLibrary } = await setup({
      calendars: { listAssignableMembers: vi.fn(async () => members) },
      guardians: { listMyChildren: vi.fn(async () => [childSummary({ id: 'child-1' })]) },
    });
    await settle(fixture);

    let compiled = fixture.nativeElement as HTMLElement;
    findButtonByText(compiled, 'Task')!.click();
    await settle(fixture);

    compiled = fixture.nativeElement as HTMLElement;
    selectValue(
      compiled.querySelector<HTMLSelectElement>('select[name="itemAssignee"]')!,
      'child-1',
    );
    await settle(fixture);

    expect(findButtonByText(compiled, 'From template')).toBeUndefined();
    expect(taskLibrary.listTaskTemplates).not.toHaveBeenCalled();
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

    it('prefills the edit form with the stored alarms and does not PATCH them when unchanged', async () => {
      const item = occurrence({ alarms: [-1440, -120] });
      const { fixture, calendars } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement as HTMLElement, 'Edit')!.click();
      await settle(fixture);

      const form = editForm(fixture);
      expect(alarmChip(form, '2 hours before')!.getAttribute('aria-pressed')).toBe('true');
      expect(alarmChip(form, '1 day before')!.getAttribute('aria-pressed')).toBe('true');
      expect(alarmChip(form, 'At start')!.getAttribute('aria-pressed')).toBe('false');

      form.dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.rescheduleItem).toHaveBeenCalled();
      expect(calendars.updateItemAlarms).not.toHaveBeenCalled();
    });

    it('PATCHes the alarms after the details and schedule when the selection changed', async () => {
      const item = occurrence({ itemId: 'item-9', calendarId: 'cal-1', alarms: [-120] });
      const { fixture, calendars } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement as HTMLElement, 'Edit')!.click();
      await settle(fixture);

      alarmChip(editForm(fixture), '2 hours before')!.click();
      await settle(fixture);
      alarmChip(editForm(fixture), '15 minutes before')!.click();
      await settle(fixture);

      editForm(fixture).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.updateItemAlarms).toHaveBeenCalledWith('cal-1', 'item-9', {
        alarms: [-15],
      });
      const rescheduleOrder = vi.mocked(calendars.rescheduleItem!).mock.invocationCallOrder[0];
      const alarmsOrder = vi.mocked(calendars.updateItemAlarms!).mock.invocationCallOrder[0];
      expect(alarmsOrder).toBeGreaterThan(rescheduleOrder);
    });

    it('shows a stored non-preset alarm as an extra chip so editing keeps it', async () => {
      const item = occurrence({ alarms: [-200] });
      const { fixture, calendars } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement as HTMLElement, 'Edit')!.click();
      await settle(fixture);

      expect(alarmChip(editForm(fixture), '3 h 20 min before')!.getAttribute('aria-pressed')).toBe(
        'true',
      );

      editForm(fixture).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.updateItemAlarms).not.toHaveBeenCalled();
    });

    it('clears non-matching alarms when all-day is switched on in the edit form', async () => {
      const item = occurrence({ itemId: 'item-2', alarms: [-60] });
      const { fixture, calendars } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => [item]) },
      });
      await settle(fixture);

      findButtonByText(fixture.nativeElement as HTMLElement, 'Edit')!.click();
      await settle(fixture);

      findToggle(editForm(fixture), 'All day').click();
      await settle(fixture);

      expect(alarmChipLabels(editForm(fixture))).toEqual([
        'On the day at 09:00',
        'The day before at 18:00',
        'The day before at 09:00',
        '2 days before at 09:00',
      ]);
      editForm(fixture).dispatchEvent(new Event('submit'));
      await settle(fixture);

      expect(calendars.updateItemAlarms).toHaveBeenCalledWith('cal-1', 'item-2', { alarms: [] });
    });

    it('shows a bell on an occurrence with alarms and none on one without', async () => {
      const withAlarm = occurrence({ itemId: 'item-1', title: 'Dentist', alarms: [-120] });
      const without = occurrence({
        itemId: 'item-2',
        title: 'Football',
        startsAt: `${today}T11:00:00Z`,
        endsAt: `${today}T12:00:00Z`,
      });
      const { fixture } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => [withAlarm, without]) },
      });
      await settle(fixture);

      const rows = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('li'));
      const dentist = rows.find((row) => row.textContent?.includes('Dentist'))!;
      const football = rows.find((row) => row.textContent?.includes('Football'))!;
      expect(dentist.querySelector('[aria-label="Has alarms"]')?.textContent?.trim()).toBe('🔔');
      expect(football.querySelector('[aria-label="Has alarms"]')).toBeNull();
    });

    it('shows one bell on a routine run whose first subtask carries the alarms', async () => {
      const first = occurrence({
        itemId: 'routine-1',
        kind: 'Task',
        title: 'Brush teeth',
        subtaskId: 'sub-1',
        parentTitle: 'Morning routine',
        alarms: [-5],
      });
      const second = occurrence({
        itemId: 'routine-1',
        kind: 'Task',
        title: 'Get dressed',
        subtaskId: 'sub-2',
        parentTitle: 'Morning routine',
        startsAt: `${today}T09:10:00Z`,
        endsAt: `${today}T09:20:00Z`,
      });
      const { fixture } = await setup({
        calendars: { listOccurrencesInRange: vi.fn(async () => [first, second]) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Morning routine');
      expect(compiled.querySelectorAll('[aria-label="Has alarms"]')).toHaveLength(1);
    });
  });
});
