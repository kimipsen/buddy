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
import { TranslationService } from '../../../../core/i18n/translation.service';
import { UsersService } from '../../../../core/users.service';
import { CalendarAgenda } from './agenda';
import { FlatOccurrence, nestOccurrence } from '../../../../../testing/occurrence-fixture';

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

  interface Stubs {
    users?: Partial<UsersService>;
    calendars?: Partial<CalendarsService>;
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
      ...stubs.calendars,
    };
    await TestBed.configureTestingModule({
      imports: [CalendarAgenda],
      providers: [
        provideRouter([]),
        { provide: UsersService, useValue: usersStub },
        { provide: CalendarsService, useValue: calendarsStub },
      ],
    }).compileComponents();

    if (stubs.url) {
      await TestBed.inject(Router).navigateByUrl(stubs.url);
    }

    const fixture = TestBed.createComponent(CalendarAgenda);

    return {
      fixture,
      calendars: calendarsStub,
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

  // ----- Eligible calendars (create-permission gating) -----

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

  describe('new item entry points', () => {
    function entryLinks(compiled: HTMLElement): HTMLAnchorElement[] {
      return Array.from(
        compiled.querySelectorAll<HTMLAnchorElement>('a[href^="/guardian/calendar/new"]'),
      );
    }

    it('links the toolbar button and the phone + button to the create page with the current view and date', async () => {
      const { fixture } = await setup({ url: '/?view=day&date=2026-03-04' });
      await settle(fixture);

      const links = entryLinks(fixture.nativeElement as HTMLElement);

      expect(links).toHaveLength(2);

      for (const link of links) {
        expect(link.getAttribute('href')).toBe('/guardian/calendar/new?view=day&date=2026-03-04');
      }
    });

    it('shows the toolbar link from sm up and the + button only on phones', async () => {
      const { fixture } = await setup();
      await settle(fixture);

      const [toolbar, floating] = entryLinks(fixture.nativeElement as HTMLElement);

      expect(toolbar.textContent?.trim()).toBe('New task or event');
      expect(toolbar.classList).toContain('max-sm:hidden');
      expect(floating.classList).toContain('sm:hidden');
      expect(floating.getAttribute('aria-label')).toBe('New task or event');
      expect(floating.textContent?.trim()).toBe('+');
    });

    it('follows the view and date as they change', async () => {
      const { fixture } = await setup({ url: '/?view=day&date=2026-03-04' });
      await settle(fixture);

      findButtonByText(fixture.nativeElement as HTMLElement, 'Next day')!.click();
      await settle(fixture);

      expect(entryLinks(fixture.nativeElement as HTMLElement)[0].getAttribute('href')).toBe(
        '/guardian/calendar/new?view=day&date=2026-03-05',
      );
    });

    it('offers no entry point when the guardian can only view calendars', async () => {
      const { fixture } = await setup({
        calendars: { listMyCalendars: vi.fn(async () => [calendarSummary({ role: 'Viewer' })]) },
      });
      await settle(fixture);

      expect(entryLinks(fixture.nativeElement as HTMLElement)).toHaveLength(0);
    });

    it('still resolves assignee names from every contributable calendar', async () => {
      const listAssignableMembers = vi.fn(async (calendarId: string) => [
        {
          userId: `user-${calendarId}`,
          givenName: 'Ida',
          familyName: calendarId,
        } as AssignableMember,
      ]);
      const { fixture } = await setup({
        calendars: {
          listMyCalendars: vi.fn(async () => [
            calendarSummary({ id: 'cal-1' }),
            calendarSummary({ id: 'cal-2', role: 'Contributor' }),
            calendarSummary({ id: 'cal-3', role: 'Viewer' }),
          ]),
          listAssignableMembers,
        },
      });
      await settle(fixture);

      expect(listAssignableMembers).toHaveBeenCalledWith('cal-1');
      expect(listAssignableMembers).toHaveBeenCalledWith('cal-2');
      expect(listAssignableMembers).not.toHaveBeenCalledWith('cal-3');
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

  // ----- Template library follows the selected assignee -----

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
