import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CalendarOccurrence, CalendarsService } from '../../../core/calendars.service';
import { ChildSummary, GuardiansService } from '../../../core/guardians.service';
import { settle } from '../../../../testing/onboarding-fixture';
import { nestOccurrence } from '../../../../testing/occurrence-fixture';
import { PackingTomorrow } from './packing-tomorrow';

describe('PackingTomorrow', () => {
  const evening = new Date(2026, 9, 13, 20, 0);
  const afternoon = new Date(2026, 9, 13, 16, 59);
  const tomorrow = '2026-10-14';
  // The component's NOW_REFRESH_INTERVAL_MS is not exported.
  const REFRESH_MS = 60_000;

  function child(id: string, givenName: string): ChildSummary {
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
      id,
      name: { givenName, familyName: 'Kid' },
      guardianLinkId: `link-${id}`,
      kind: 'Parent',
      language: 'en',
      timeZoneId: 'UTC',
    };
  }

  function item(
    itemId: string,
    subtaskId: string,
    assignedTo: string | null,
    isCompleted = false,
    eveningBeforeFrom: string | null = '17:00:00',
  ): CalendarOccurrence {
    return nestOccurrence<CalendarOccurrence>({
      itemId,
      kind: 'Task',
      title: subtaskId,
      icon: '🎒',
      iconOverride: null,
      color: '#000',
      isAllDay: false,
      isCompleted,
      isSkipped: false,
      isRepeating: false,
      createdBy: 'guardian-1',
      lastModifiedBy: 'guardian-1',
      assignedTo,
      calendarId: 'cal-1',
      calendarName: 'Home',
      timing: { kind: 1, dueAt: `${tomorrow}T05:45:00Z` },
      routine: {
        subtaskId,
        parentTitle: 'School bag',
        parentIcon: '🎒',
        checklist: { eveningBeforeFrom },
      },
    });
  }

  beforeEach(() => {
    // setTimeout stays real so settle() keeps working.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  });

  afterEach(() => {
    // Destroy fixtures while the fake clearInterval is still installed.
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function setup(at: Date, occurrences: CalendarOccurrence[]) {
    vi.setSystemTime(at);
    const calendars = { listOccurrencesInRange: vi.fn(async () => occurrences) };
    const guardians = {
      listMyChildren: vi.fn(async () => [child('emil', 'Emil'), child('ida', 'Ida')]),
    };

    await TestBed.configureTestingModule({
      imports: [PackingTomorrow],
      providers: [
        provideRouter([]),
        { provide: CalendarsService, useValue: calendars },
        { provide: GuardiansService, useValue: guardians },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(PackingTomorrow);
    await settle(fixture);

    return { fixture, compiled: fixture.nativeElement as HTMLElement, calendars };
  }

  it("lists each child's unpacked list for tomorrow after its evening time, linking to the library", async () => {
    const { fixture, compiled, calendars } = await setup(evening, [
      item('bag-emil', 'lunchbox', 'emil', true),
      item('bag-emil', 'gym', 'emil'),
      item('bag-emil', 'glasses', 'emil'),
      item('bag-ida', 'lunchbox', 'ida'),
    ]);

    expect(calendars.listOccurrencesInRange).toHaveBeenCalledWith(tomorrow, tomorrow);
    const card = compiled.querySelector('[data-testid="packing-tomorrow"]')!;
    expect(card.textContent).toContain('Packing for tomorrow');
    // Whole in one dashboard column, spaced like the other cards.
    expect([...card.classList]).toEqual(
      expect.arrayContaining(['mb-6', 'block', 'break-inside-avoid']),
    );
    const rows = Array.from(card.querySelectorAll('a')).map((a) =>
      a.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(rows).toEqual([
      '🎒 Emil hasn’t packed for tomorrow: 1 of 3 items · School bag',
      '🎒 Ida hasn’t packed for tomorrow: 0 of 1 items · School bag',
    ]);
    expect(fixture.componentInstance['lists']().map((list) => list.key)).toEqual([
      'cal-1:bag-emil',
      'cal-1:bag-ida',
    ]);
    expect(card.querySelector('a')!.getAttribute('href')).toBe('/guardian/task-library?child=emil');
  });

  it('loads the new tomorrow when the dashboard stays open past midnight', async () => {
    const { fixture, calendars } = await setup(evening, []);

    vi.setSystemTime(new Date(2026, 9, 14, 0, 1));
    fixture.componentInstance['now'].set(Date.now());
    await settle(fixture);

    expect(calendars.listOccurrencesInRange).toHaveBeenLastCalledWith('2026-10-15', '2026-10-15');
  });

  it('does not reload on the minute tick while tomorrow stays the same', async () => {
    const { fixture, calendars } = await setup(evening, []);

    vi.setSystemTime(evening.getTime() + 60_000);
    fixture.componentInstance['now'].set(Date.now());
    await settle(fixture);

    expect(calendars.listOccurrencesInRange).toHaveBeenCalledTimes(1);
  });

  it('is hidden before the evening time', async () => {
    const { compiled } = await setup(afternoon, [item('bag-emil', 'gym', 'emil')]);

    expect(compiled.querySelector('[data-testid="packing-tomorrow"]')).toBeNull();
  });

  it('leaves out packed lists, day-only lists and lists of someone else’s child', async () => {
    const { compiled } = await setup(evening, [
      item('packed', 'lunchbox', 'emil', true),
      item('day-only', 'lunchbox', 'emil', false, null),
      item('stranger', 'lunchbox', 'someone-else'),
      item('unassigned', 'lunchbox', null),
    ]);

    expect(compiled.querySelector('[data-testid="packing-tomorrow"]')).toBeNull();
  });

  it.each([
    { name: 'shows the list at exactly its evening minute', h: 17, m: 30, shown: true },
    { name: 'stays hidden a half hour before its evening time', h: 17, m: 0, shown: false },
    { name: 'shows the list a minute after its evening minute', h: 17, m: 31, shown: true },
  ])('$name', async ({ h, m, shown }) => {
    const { compiled } = await setup(new Date(2026, 9, 13, h, m), [
      item('bag-emil', 'gym', 'emil', false, '17:30:00'),
    ]);

    const card = compiled.querySelector('[data-testid="packing-tomorrow"]');
    expect(card === null).toBe(!shown);
  });

  it('shows the card when the minute tick moves the clock past the evening time', async () => {
    const { fixture, compiled } = await setup(new Date(2026, 9, 13, 16, 59, 30), [
      item('bag-emil', 'gym', 'emil'),
    ]);
    expect(compiled.querySelector('[data-testid="packing-tomorrow"]')).toBeNull();

    vi.advanceTimersByTime(REFRESH_MS);
    await settle(fixture);

    expect(compiled.querySelector('[data-testid="packing-tomorrow"]')).not.toBeNull();
  });

  it('clears the refresh interval when destroyed', async () => {
    const { fixture } = await setup(evening, [item('bag-emil', 'gym', 'emil')]);
    const before = vi.getTimerCount();
    expect(before).toBeGreaterThan(0);

    fixture.destroy();

    expect(vi.getTimerCount()).toBe(before - 1);
  });

  it('ignores occurrences that are not tasks with a packing checklist', async () => {
    // The API does not send these combinations; this pins the load filter's contract defensively.
    const noRoutine = nestOccurrence<CalendarOccurrence>({
      ...item('no-routine', 'x', 'ida'),
      routine: null,
      timing: { kind: 0, startsAt: `${tomorrow}T05:45:00Z`, endsAt: `${tomorrow}T06:00:00Z` },
    });
    const noChecklist = nestOccurrence<CalendarOccurrence>({
      ...item('no-checklist', 'x', 'ida'),
      routine: {
        subtaskId: 'x',
        parentTitle: 'School bag',
        parentIcon: '🎒',
        checklist: null,
      },
      timing: { kind: 0, startsAt: `${tomorrow}T05:45:00Z`, endsAt: `${tomorrow}T06:00:00Z` },
    });
    const { fixture } = await setup(evening, [
      item('bag-emil', 'gym', 'emil'),
      { ...item('event-ida', 'lunchbox', 'ida'), kind: 'Event' },
      noRoutine,
      noChecklist,
    ]);

    expect(fixture.componentInstance['lists']().map((list) => list.key)).toEqual([
      'cal-1:bag-emil',
    ]);
  });
});
