import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CalendarOccurrence, CalendarsService } from '../../../core/calendars.service';
import { todayIsoDate } from '../../../core/date-utils';
import { UsersService } from '../../../core/users.service';
import { EventsToday } from './events-today';
import { FlatOccurrence, nestOccurrence } from '../../../../testing/occurrence-fixture';

describe('EventsToday', () => {
  const today = todayIsoDate();

  function occurrence(
    overrides: Partial<FlatOccurrence<CalendarOccurrence>> = {},
  ): CalendarOccurrence {
    return nestOccurrence<CalendarOccurrence>({
      itemId: 'event-1',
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
  }

  async function setup(stubs: Stubs = {}) {
    // UsersService isn't injected by EventsToday itself, but its template's userDate pipe injects
    // it directly (to read timeZoneId), so it still needs a DI-friendly stub here.
    const usersStub: Partial<UsersService> = {
      timeZoneId: signal('UTC').asReadonly(),
      ...stubs.users,
    };
    const calendarsStub: Partial<CalendarsService> = {
      listTodayOccurrences: vi.fn(async () => []),
      ...stubs.calendars,
    };

    await TestBed.configureTestingModule({
      imports: [EventsToday],
      providers: [
        { provide: UsersService, useValue: usersStub },
        { provide: CalendarsService, useValue: calendarsStub },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(EventsToday);

    return { fixture, calendars: calendarsStub };
  }

  // loadEvents chains a single await, but per docs/testing.md a stubbed service's plain Promise
  // never registers as a PendingTask under zoneless change detection, so whenStable() alone
  // wouldn't reliably wait for it -- flush a generous number of times instead (same pattern as
  // tasks-today.spec.ts, this widget's sibling).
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

  it('shows the loading spinner while events are loading', async () => {
    const { fixture } = await setup();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-loading-spinner')).toBeTruthy();
  });

  it('shows the empty state once loading finishes with no events', async () => {
    const { fixture } = await setup();
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-loading-spinner')).toBeFalsy();
    expect(compiled.textContent).toContain('Nothing else on the calendar today.');
  });

  it('shows the translated error message when loading events fails', async () => {
    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Unable to load today’s events.');
    expect(compiled.textContent).not.toContain('Nothing else on the calendar today.');
  });

  it('renders an event with its icon and title', async () => {
    const dentist = occurrence({ title: 'Dentist', icon: '🦷' });
    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [dentist]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Dentist');
    expect(compiled.textContent).toContain('🦷');
  });

  it('renders a start time for a timed event', async () => {
    const timed = occurrence({ itemId: 'timed', title: 'Dentist', startsAt: `${today}T09:00:00Z` });
    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [timed]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const item = Array.from(compiled.querySelectorAll('li')).find((li) =>
      li.textContent?.includes('Dentist'),
    );
    // The template's ml-auto span only renders `@if (event.startsAt)`.
    const timeSpan = item?.querySelector('.ml-auto');
    expect(timeSpan?.textContent?.trim()).not.toBe('');
  });

  it('shows only events, filtering out tasks from the same mixed response', async () => {
    const event = occurrence({ itemId: 'event-1', kind: 'Event', title: 'Dentist' });
    const task = occurrence({
      itemId: 'task-1',
      kind: 'Task',
      title: 'Buy groceries',
      startsAt: null,
      dueAt: `${today}T17:00:00Z`,
    });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [task, event]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Dentist');
    expect(compiled.textContent).not.toContain('Buy groceries');
  });

  it('sorts same-day events by start time, earliest first, regardless of fetch order', async () => {
    const late = occurrence({
      itemId: 'late',
      title: 'Late meeting',
      startsAt: `${today}T18:00:00Z`,
    });
    const early = occurrence({
      itemId: 'early',
      title: 'Early meeting',
      startsAt: `${today}T08:00:00Z`,
    });

    // Deliberately out of order to prove the component sorts, not just echoes fetch order.
    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [late, early]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const text = compiled.textContent ?? '';
    expect(text.indexOf('Early meeting')).toBeLessThan(text.indexOf('Late meeting'));
  });

  it('requests only today’s occurrences once on load', async () => {
    const { fixture, calendars } = await setup();
    await settle(fixture);

    expect(calendars.listTodayOccurrences).toHaveBeenCalledTimes(1);
  });

  it('marks an event whose end time has passed as done', async () => {
    const past = occurrence({
      itemId: 'past',
      title: 'Morning meeting',
      startsAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [past]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const item = Array.from(compiled.querySelectorAll('li')).find((li) =>
      li.textContent?.includes('Morning meeting'),
    );
    expect(item?.querySelector('.line-through')?.textContent).toContain('Morning meeting');
    expect(item?.textContent).toContain('✓');
  });

  it('does not mark an upcoming event as done', async () => {
    const upcoming = occurrence({
      itemId: 'upcoming',
      title: 'Afternoon meeting',
      startsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [upcoming]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const item = Array.from(compiled.querySelectorAll('li')).find((li) =>
      li.textContent?.includes('Afternoon meeting'),
    );
    expect(item?.querySelector('.line-through')).toBeFalsy();
  });

  it('shows a progress fill for an event that is currently in progress', async () => {
    const ongoing = occurrence({
      itemId: 'ongoing',
      title: 'Team standup',
      startsAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [ongoing]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const item = Array.from(compiled.querySelectorAll('li')).find((li) =>
      li.textContent?.includes('Team standup'),
    );
    expect(item?.style.background).toContain('linear-gradient');
    expect(item?.querySelector('.line-through')).toBeFalsy();
  });

  it('never marks an all-day event as done or in progress, regardless of the time', async () => {
    const allDay = occurrence({
      itemId: 'all-day',
      title: 'School holiday',
      isAllDay: true,
      startsAt: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });

    const { fixture } = await setup({
      calendars: { listTodayOccurrences: vi.fn(async () => [allDay]) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    const item = Array.from(compiled.querySelectorAll('li')).find((li) =>
      li.textContent?.includes('School holiday'),
    );
    expect(item?.querySelector('.line-through')).toBeFalsy();
    expect(item?.style.background).toBeFalsy();
  });

  describe('with a fake clock', () => {
    const DAY = '2026-03-15';
    const at = (hhmmss: string) => `${DAY}T${hhmmss}Z`;
    // NOW_REFRESH_INTERVAL_MS in events-today.ts is not exported.
    const REFRESH_MS = 60_000;

    beforeEach(() => {
      // Fake only Date and the interval functions: setTimeout stays real so settle() keeps working.
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    });

    afterEach(() => {
      // Destroy fixtures while the fake clearInterval is still installed, then restore real timers
      // so nothing leaks into other specs.
      TestBed.resetTestingModule();
      vi.useRealTimers();
    });

    async function setupAt(now: string, event: Partial<FlatOccurrence<CalendarOccurrence>> = {}) {
      // Before createComponent: `now` is read in a field initialiser.
      vi.setSystemTime(new Date(at(now)));
      const result = await setup({
        calendars: {
          listTodayOccurrences: vi.fn(async () => [
            occurrence({ startsAt: at('09:00:00'), endsAt: at('10:00:00'), ...event }),
          ]),
        },
      });
      await settle(result.fixture);
      return result;
    }

    function itemOf(fixture: { nativeElement: unknown }, title = 'Dentist') {
      const item = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('li')).find(
        (li) => li.textContent?.includes(title),
      );
      expect(item).toBeTruthy();
      return item as HTMLLIElement;
    }

    // The percentages of the gradient only: jsdom may normalise the colour literal.
    function fillStops(item: HTMLElement): number[] {
      return Array.from(item.style.background.matchAll(/(\d+(?:\.\d+)?)%/g), (m) => Number(m[1]));
    }

    it.each([
      ['09:15:00', 25],
      ['09:30:00', 50],
    ])(
      'shows the share of the event that has passed as the progress fill (now %s)',
      async (now, percent) => {
        const { fixture } = await setupAt(now);
        const item = itemOf(fixture);

        expect(fillStops(item)).toEqual([percent, percent]);
        expect(item.querySelector('.line-through')).toBeFalsy();
      },
    );

    it('is done, with no progress fill, exactly when the event ends', async () => {
      const { fixture } = await setupAt('10:00:00');
      const item = itemOf(fixture);

      expect(item.querySelector('.line-through')).toBeTruthy();
      expect(item.textContent).toContain('✓');
      expect(item.style.background).toBe('');
    });

    it('is in progress at 0% exactly when the event starts', async () => {
      const { fixture } = await setupAt('09:00:00');
      const item = itemOf(fixture);

      expect(item.style.background).not.toBe('');
      expect(fillStops(item)).toEqual([0, 0]);
      expect(item.querySelector('.line-through')).toBeFalsy();
    });

    it('shows no progress fill for an event that is over', async () => {
      const { fixture } = await setupAt('11:00:00');
      const item = itemOf(fixture);

      expect(item.querySelector('.line-through')).toBeTruthy();
      expect(item.style.background).toBe('');
    });

    it('shows no progress fill for an event that has not started', async () => {
      const { fixture } = await setupAt('08:00:00');
      const item = itemOf(fixture);

      expect(item.querySelector('.line-through')).toBeFalsy();
      expect(item.style.background).toBe('');
    });

    it('refreshes the progress each minute while the page stays open', async () => {
      const { fixture } = await setupAt('09:59:00');
      expect(itemOf(fixture).style.background).not.toBe('');
      expect(itemOf(fixture).querySelector('.line-through')).toBeFalsy();

      vi.advanceTimersByTime(REFRESH_MS);
      await settle(fixture);

      const item = itemOf(fixture);
      expect(item.querySelector('.line-through')).toBeTruthy();
      expect(item.style.background).toBe('');
    });

    it('stops refreshing once the component is destroyed', async () => {
      const { fixture } = await setupAt('09:30:00');
      const before = vi.getTimerCount();
      expect(before).toBeGreaterThan(0);

      fixture.destroy();

      expect(vi.getTimerCount()).toBe(before - 1);
    });
  });
});
