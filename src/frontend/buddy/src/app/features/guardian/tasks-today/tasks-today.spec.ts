import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AssignableMember,
  CalendarOccurrence,
  CalendarsService,
  TaskCompletion,
} from '../../../core/calendars.service';
import { CurrentUser, UsersService } from '../../../core/users.service';
import { PER_ITEM_REQUEST_CONCURRENCY } from '../../../core/map-with-concurrency';
import { TasksToday } from './tasks-today';
import { FlatOccurrence, nestOccurrence } from '../../../../testing/occurrence-fixture';

describe('TasksToday', () => {
  const currentUser: CurrentUser = {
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
    id: 'guardian-1',
    email: { value: 'guardian@buddy.test', isVerified: true },
    userName: 'guardian',
    name: { givenName: 'Gina', familyName: 'G' },
    callingName: '',
    timeZoneId: 'UTC',
    language: 'en',
  };

  const today = '2026-03-10';

  // Midday, so the times an hour or two from now that the tests use stay on the same day. On the
  // real clock they cross midnight late in the evening, which splits a routine into two rows.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${today}T12:00:00Z`));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function task(overrides: Partial<FlatOccurrence<CalendarOccurrence>> = {}): CalendarOccurrence {
    return nestOccurrence<CalendarOccurrence>({
      itemId: 'task-1',
      kind: 'Task',
      title: 'Clean room',
      icon: '🧹',
      iconOverride: null,
      color: '#000',
      startsAt: null,
      endsAt: null,
      dueAt: `${today}T00:00:00Z`,
      isAllDay: true,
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
  }

  async function setup(stubs: Stubs = {}) {
    const usersStub: Partial<UsersService> = {
      ensureCurrentUser: vi.fn(async () => currentUser),
      timeZoneId: signal(currentUser.timeZoneId).asReadonly(),
      ...stubs.users,
    };
    const calendarsStub: Partial<CalendarsService> = {
      listTodayOccurrences: vi.fn(async () => []),
      listAssignableMembers: vi.fn(async () => []),
      setTaskCompletion: vi.fn(),
      ...stubs.calendars,
    };

    await TestBed.configureTestingModule({
      imports: [TasksToday],
      providers: [
        provideRouter([]),
        { provide: UsersService, useValue: usersStub },
        { provide: CalendarsService, useValue: calendarsStub },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TasksToday);

    return { fixture, users: usersStub, calendars: calendarsStub };
  }

  // loadTasks and toggleTask each chain more than one await (Promise.all, a rejection sometimes
  // taking an extra microtask turn to propagate, a follow-up fetch for assignee names) before the
  // signals driving the template settle -- a single whenStable() flush isn't always enough, so
  // flush a generous fixed number of times rather than guessing when it's "probably" done.
  async function settle(fixture: {
    detectChanges: () => void;
    whenStable: () => Promise<boolean>;
  }) {
    fixture.detectChanges();

    for (let i = 0; i < 10; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  function findCheckbox(compiled: HTMLElement, title: string): HTMLButtonElement | undefined {
    return (
      compiled.querySelector<HTMLButtonElement>(`button[role="switch"][aria-label="${title}"]`) ??
      undefined
    );
  }

  function isChecked(checkbox: HTMLButtonElement): boolean {
    return checkbox.getAttribute('aria-checked') === 'true';
  }

  // Text of the section under the given heading ('Overdue' / 'Due today'), or null if not shown.
  function sectionText(compiled: HTMLElement, heading: string): string | null {
    const label = Array.from(compiled.querySelectorAll('p')).find(
      (p) => p.textContent?.trim() === heading,
    );
    return label?.parentElement?.textContent ?? null;
  }

  const anHourAgo = () => new Date(Date.now() - 60 * 60 * 1000).toISOString();

  it('shows the loading spinner while tasks are loading', async () => {
    const { fixture } = await setup();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-loading-spinner')).toBeTruthy();
  });

  it('shows the empty state once loading finishes with no tasks', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('No tasks due today.');
  });

  it('shows the translated error message when loading tasks fails', async () => {
    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Unable to load today’s tasks.');
  });

  it('does not treat an all-day task due today as overdue', async () => {
    const allDayTask = task({
      itemId: 'all-day',
      title: 'All day chore',
      isAllDay: true,
      dueAt: `${today}T00:00:00Z`,
    });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [allDayTask]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).not.toContain('Overdue');
    expect(compiled.textContent).toContain('Due today');
    expect(compiled.textContent).toContain('All day chore');
  });

  it('treats a timed task past its due time today as overdue, and one not yet due as due today', async () => {
    const overdueTask = task({
      itemId: 'overdue-task',
      title: 'Past due chore',
      isAllDay: false,
      dueAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });
    const upcomingTask = task({
      itemId: 'upcoming-task',
      title: 'Later chore',
      isAllDay: false,
      dueAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [overdueTask, upcomingTask]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Overdue');
    expect(compiled.textContent).toContain('Past due chore');
    expect(compiled.textContent).toContain('Due today');
    expect(compiled.textContent).toContain('Later chore');
  });

  it('never shows a finished task as overdue, even one finished after its due time', async () => {
    const finishedLate = task({
      title: 'Finished late',
      isAllDay: false,
      dueAt: anHourAgo(),
      isCompleted: true,
    });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [finishedLate]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(sectionText(compiled, 'Overdue')).toBeNull();
    expect(sectionText(compiled, 'Due today')).toContain('Finished late');
  });

  it('moves an overdue task out of Overdue when it is marked done, and back when undone', async () => {
    const pastDue = task({ title: 'Past due chore', isAllDay: false, dueAt: anHourAgo() });
    const setTaskCompletion = vi.fn(async () => ({
      itemId: 'task-1',
      occurrenceDate: today,
      isCompleted: true,
    }));

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [pastDue]), setTaskCompletion },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(sectionText(compiled, 'Overdue')).toContain('Past due chore');
    expect(sectionText(compiled, 'Due today')).toBeNull();

    findCheckbox(compiled, 'Past due chore')!.click();
    await settle(fixture);

    expect(sectionText(compiled, 'Overdue')).toBeNull();
    expect(sectionText(compiled, 'Due today')).toContain('Past due chore');

    findCheckbox(compiled, 'Past due chore')!.click();
    await settle(fixture);

    expect(sectionText(compiled, 'Overdue')).toContain('Past due chore');
    expect(sectionText(compiled, 'Due today')).toBeNull();
  });

  it('shows a completed task with a checked, strikethrough checkbox', async () => {
    const completedTask = task({ title: 'Done chore', isCompleted: true });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [completedTask]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const checkbox = findCheckbox(compiled, 'Done chore');
    expect(checkbox && isChecked(checkbox)).toBe(true);

    const title = Array.from(compiled.querySelectorAll('span')).find(
      (span) => span.textContent?.trim() === 'Done chore',
    );
    expect(title?.classList.contains('line-through')).toBe(true);
  });

  it('shows the assignee name for an assigned task when it can be resolved', async () => {
    const assignedTask = task({ title: 'Take out trash', assignedTo: 'child-1' });
    const members: AssignableMember[] = [
      { userId: 'child-1', givenName: 'Sam', familyName: 'Kid' },
    ];

    const { fixture } = await setup({
      calendars: {
        listTodayOccurrences: vi.fn(async () => [assignedTask]),
        listAssignableMembers: vi.fn(async () => members),
      },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Sam Kid');
  });

  it('allows toggling an unassigned task and marks it done', async () => {
    const unassignedTask = task({ title: 'Water plants', assignedTo: null });
    const completion: TaskCompletion = {
      itemId: 'task-1',
      occurrenceDate: today,
      isCompleted: true,
    };
    const setTaskCompletion = vi.fn(async () => completion);

    const { fixture, calendars } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [unassignedTask]), setTaskCompletion },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const checkbox = findCheckbox(compiled, 'Water plants')!;
    expect(checkbox.disabled).toBe(false);

    checkbox.click();
    await settle(fixture);

    expect(calendars.setTaskCompletion).toHaveBeenCalledWith('cal-1', 'task-1', today, true, null);
    const updated = findCheckbox(compiled, 'Water plants');
    expect(updated && isChecked(updated)).toBe(true);
  });

  it('allows toggling a task assigned to the signed-in guardian', async () => {
    const ownTask = task({ title: 'Pack lunch', assignedTo: 'guardian-1' });
    const setTaskCompletion = vi.fn(
      async () =>
        ({ itemId: 'task-1', occurrenceDate: today, isCompleted: true }) as TaskCompletion,
    );

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [ownTask]), setTaskCompletion },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const checkbox = findCheckbox(compiled, 'Pack lunch')!;
    expect(checkbox.disabled).toBe(false);

    checkbox.click();
    await settle(fixture);

    expect(setTaskCompletion).toHaveBeenCalledWith('cal-1', 'task-1', today, true, null);
  });

  it('disables the checkbox for a task assigned to someone else and refuses to toggle it', async () => {
    const othersTask = task({ title: 'Feed the dog', assignedTo: 'other-guardian' });
    const setTaskCompletion = vi.fn();

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [othersTask]), setTaskCompletion },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const checkbox = findCheckbox(compiled, 'Feed the dog')!;
    expect(checkbox.disabled).toBe(true);

    checkbox.click();
    await settle(fixture);

    expect(setTaskCompletion).not.toHaveBeenCalled();
  });

  // ----- Multi-subtask rollup -----

  describe('rolling up a template-scheduled run', () => {
    function subtaskOf(
      run: string,
      subtaskId: string,
      overrides: Partial<FlatOccurrence<CalendarOccurrence>> = {},
    ): CalendarOccurrence {
      return task({ itemId: run, subtaskId, parentTitle: 'Morning routine', ...overrides });
    }

    it('shows a single row with a fraction-complete badge instead of one row per subtask', async () => {
      const subtasks = [
        subtaskOf('run-1', 'sub-1', {
          title: 'Brush teeth',
          isCompleted: true,
          startsAt: `${today}T08:00:00Z`,
          isAllDay: false,
        }),
        subtaskOf('run-1', 'sub-2', {
          title: 'Get dressed',
          isCompleted: false,
          startsAt: `${today}T08:10:00Z`,
          isAllDay: false,
        }),
        subtaskOf('run-1', 'sub-3', {
          title: 'Eat breakfast',
          isCompleted: false,
          startsAt: `${today}T08:20:00Z`,
          isAllDay: false,
        }),
      ];

      const { fixture } = await setup({
        calendars: { listTodayOccurrences: vi.fn(async () => subtasks) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent?.match(/Morning routine/g)?.length).toBe(1);
      expect(compiled.textContent).not.toContain('Brush teeth');
      expect(compiled.textContent).toContain('1 of 3 done');
    });

    it('does not render a checkbox for a rolled-up multi-subtask row', async () => {
      const subtasks = [
        subtaskOf('run-1', 'sub-1', {
          title: 'Brush teeth',
          startsAt: `${today}T08:00:00Z`,
          isAllDay: false,
        }),
        subtaskOf('run-1', 'sub-2', {
          title: 'Get dressed',
          startsAt: `${today}T08:10:00Z`,
          isAllDay: false,
        }),
      ];

      const { fixture } = await setup({
        calendars: { listTodayOccurrences: vi.fn(async () => subtasks) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('button[role="switch"]')).toBeNull();
    });

    it('is not yet overdue while its LAST subtask is still in the future, even if an earlier one is already past its own time', async () => {
      const notYetOverdue = [
        subtaskOf('run-1', 'sub-1', {
          title: 'Brush teeth',
          startsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
          isAllDay: false,
        }),
        subtaskOf('run-1', 'sub-2', {
          title: 'Eat breakfast',
          startsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          isAllDay: false,
        }),
      ];

      const { fixture } = await setup({
        calendars: { listTodayOccurrences: vi.fn(async () => notYetOverdue) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).not.toContain('Overdue');
      expect(compiled.textContent).toContain('Due today');
    });

    it("becomes overdue once its LAST subtask's due time has passed", async () => {
      const bothOverdue = [
        subtaskOf('run-2', 'sub-1', {
          title: 'Brush teeth',
          startsAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          isAllDay: false,
        }),
        subtaskOf('run-2', 'sub-2', {
          title: 'Eat breakfast',
          startsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
          isAllDay: false,
        }),
      ];

      const { fixture } = await setup({
        calendars: { listTodayOccurrences: vi.fn(async () => bothOverdue) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Overdue');
    });

    it('is still overdue while only some of its subtasks are done', async () => {
      const halfDone = [
        subtaskOf('run-3', 'sub-1', { startsAt: anHourAgo(), isAllDay: false, isCompleted: true }),
        subtaskOf('run-3', 'sub-2', { startsAt: anHourAgo(), isAllDay: false }),
      ];

      const { fixture } = await setup({
        calendars: { listTodayOccurrences: vi.fn(async () => halfDone) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(sectionText(compiled, 'Overdue')).toContain('Morning routine');
    });

    it('is never overdue once every subtask is done, even past its due time', async () => {
      const allDone = [
        subtaskOf('run-4', 'sub-1', { startsAt: anHourAgo(), isAllDay: false, isCompleted: true }),
        subtaskOf('run-4', 'sub-2', { startsAt: anHourAgo(), isAllDay: false, isCompleted: true }),
      ];

      const { fixture } = await setup({
        calendars: { listTodayOccurrences: vi.fn(async () => allDone) },
      });
      await settle(fixture);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(sectionText(compiled, 'Overdue')).toBeNull();
      expect(sectionText(compiled, 'Due today')).toContain('Morning routine');
    });
  });

  it('shows an error and keeps the list visible when toggling a task fails', async () => {
    const unassignedTask = task({ title: 'Water plants', assignedTo: null });
    const setTaskCompletion = vi.fn(async () => Promise.reject(new Error('boom')));

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [unassignedTask]), setTaskCompletion },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    findCheckbox(compiled, 'Water plants')!.click();
    await settle(fixture);

    expect(compiled.textContent).toContain('Unable to update this task.');
    expect(compiled.textContent).toContain('Water plants');
  });

  // Regression guard: one listAssignableMembers per distinct calendar with assigned tasks used to
  // fire for every calendar at once. Bounded by the shared cap now, and every name still resolves.
  it('caps concurrent assignable-member lookups and still resolves every assignee name', async () => {
    const calendarCount = PER_ITEM_REQUEST_CONCURRENCY * 2 + 1;
    const tasks = Array.from({ length: calendarCount }, (_, i) =>
      task({
        itemId: `task-${i}`,
        title: `Chore ${i}`,
        calendarId: `cal-${i}`,
        assignedTo: `kid-${i}`,
      }),
    );
    const waiting: (() => void)[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const listAssignableMembers = vi.fn((calendarId: string) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      const index = calendarId.split('-')[1];
      return new Promise<AssignableMember[]>((resolve) =>
        waiting.push(() => {
          inFlight--;
          resolve([{ userId: `kid-${index}`, givenName: `Kid${index}`, familyName: 'Test' }]);
        }),
      );
    });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => tasks), listAssignableMembers },
    });
    await settle(fixture);

    expect(listAssignableMembers).toHaveBeenCalledTimes(PER_ITEM_REQUEST_CONCURRENCY);

    while (waiting.length > 0) {
      waiting.shift()!();
      await settle(fixture);
    }

    expect(listAssignableMembers).toHaveBeenCalledTimes(calendarCount);
    expect(maxInFlight).toBe(PER_ITEM_REQUEST_CONCURRENCY);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    tasks.forEach((_, i) => expect(text).toContain(`Kid${i} Test`));
  });
});
