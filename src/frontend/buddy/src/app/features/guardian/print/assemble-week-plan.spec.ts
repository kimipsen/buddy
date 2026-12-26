import { describe, expect, it } from 'vitest';

import { CalendarItemOccurrence } from '../../../core/calendars.service';
import { MealPlanEntry } from '../../../core/mealplans.service';
import { Night } from '../../../core/night-duty.service';
import { PickupOccurrence } from '../../../core/pickups.service';
import {
  PRINT_ROW_KIND,
  PrintTemplate,
  PrintTemplateRow,
  emptyRow,
} from '../../../core/print-templates.service';
import { WorkDay, WorkLocation } from '../../../core/work-locations.service';
import { assembleWeekPlan } from './assemble-week-plan';
import { WeekPlanSources } from './week-plan-model';
import { FlatOccurrence, nestOccurrence } from '../../../../testing/occurrence-fixture';

const TZ = 'Europe/Copenhagen';
const OPTIONS = {
  start: '2026-09-28',
  locale: 'en',
  timeZone: TZ,
  labels: {
    week: 'Week',
    selfEscort: 'Alone',
    playdate: 'Playdate',
    babysitter: 'Babysitter',
    overnight: 'Overnight',
  },
  includeSubtasks: false,
};

function template(rows: PrintTemplateRow[], overrides: Partial<PrintTemplate> = {}): PrintTemplate {
  return {
    id: 't',
    ownerUserId: 'me',
    ownerGroupId: null,
    name: 'Ugeplan',
    paperSize: 'A4',
    defaultStartWeekday: 'Monday',
    showWeekNumber: true,
    rows,
    guardianColors: [],
    babysitterColors: [],
    ...overrides,
  };
}

function row(
  kind: PrintTemplateRow['kind'],
  overrides: Partial<PrintTemplateRow> = {},
): PrintTemplateRow {
  return { ...emptyRow(kind, 'Row'), ...overrides };
}

function sources(overrides: Partial<WeekPlanSources> = {}): WeekPlanSources {
  return {
    meals: new Map(),
    pickups: new Map(),
    workDays: new Map(),
    nights: new Map(),
    occurrences: new Map(),
    names: new Map([
      ['dad', 'Far'],
      ['mum', 'Mor'],
      ['signe', 'Signe'],
      ['viggo', 'Viggo'],
    ]),
    ...overrides,
  };
}

function occurrence(
  overrides: Partial<FlatOccurrence<CalendarItemOccurrence>>,
): CalendarItemOccurrence {
  return nestOccurrence<CalendarItemOccurrence>({
    itemId: 'i',
    kind: 'Event',
    title: 'Item',
    icon: '📅',
    iconOverride: null,
    color: '#000',
    startsAt: null,
    endsAt: null,
    dueAt: null,
    isAllDay: false,
    isCompleted: false,
    isSkipped: false,
    isRepeating: false,
    createdBy: 'dad',
    lastModifiedBy: 'dad',
    assignedTo: null,
    ...overrides,
  });
}

describe('assembleWeekPlan', () => {
  describe('columns and week number', () => {
    it.each([
      ['2026-09-28', 'Monday', 'Week 40'],
      ['2026-09-29', 'Tuesday', 'Week 40–41'],
      ['2026-10-04', 'Sunday', 'Week 40–41'],
      ['2026-12-28', 'Monday', 'Week 53'],
      ['2027-01-03', 'Sunday', 'Week 53–1'],
    ])('starting %s makes %s column one (%s)', (start, weekday, weekLabel) => {
      const model = assembleWeekPlan(template([]), sources(), { ...OPTIONS, start });

      expect(model.days).toHaveLength(7);
      expect(model.days[0].date).toBe(start);
      expect(model.days[0].weekday).toBe(weekday);
      expect(model.weekLabel).toBe(weekLabel);
    });

    it('labels each column with its day and short month in the plan’s locale', () => {
      const model = assembleWeekPlan(template([]), sources(), OPTIONS);

      expect(model.days[0].dayLabel).toBe('Sep 28');
      expect(model.days[3].dayLabel).toBe('Oct 1');
    });

    it('omits the week number when the template hides it', () => {
      expect(
        assembleWeekPlan(template([], { showWeekNumber: false }), sources(), OPTIONS).weekLabel,
      ).toBeNull();
    });

    it('carries the paper size and keeps the row order and labels as typed', () => {
      const model = assembleWeekPlan(
        template(
          [
            row(PRINT_ROW_KIND.blank, { label: 'Signes aktiviteter', heightWeight: 3 }),
            row(PRINT_ROW_KIND.blank),
          ],
          {
            paperSize: 'A3',
          },
        ),
        sources(),
        OPTIONS,
      );

      expect(model.paperSize).toBe('A3');
      expect(model.rows.map((r) => r.label)).toEqual(['Signes aktiviteter', 'Row']);
      expect(model.rows[0].heightWeight).toBe(3);
      expect(model.rows[0].cells).toEqual(Array(7).fill({ type: 'blank' }));
    });
  });

  describe('meal rows', () => {
    const entry = (
      date: string,
      slot: MealPlanEntry['slot'],
      mealName: string,
      eatingOut: MealPlanEntry['eatingOut'] = 'None',
    ) => ({ date, slot, mealName, eatingOut }) as MealPlanEntry;

    it('prints the meal for the row’s slot on its day, from the family or group scope', () => {
      const meals = new Map([
        [
          'child:signe',
          [
            entry('2026-09-28', 'Dinner', 'Rejer'),
            entry('2026-09-28', 'Lunch', 'Rugbrød'),
            entry('2026-09-30', 'Dinner', 'Pasta'),
          ],
        ],
        ['group:fam', [entry('2026-09-29', 'Dinner', 'Butterchicken')]],
      ]);

      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.meal, { childId: 'signe', mealSlot: 'Dinner' }),
          row(PRINT_ROW_KIND.meal, { mealGroupId: 'fam', mealSlot: 'Dinner' }),
        ]),
        sources({ meals }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'text',
        value: { text: 'Rejer', icon: null, color: null },
      });
      expect(model.rows[0].cells[1]).toEqual({ type: 'blank' });
      expect(model.rows[0].cells[2]).toMatchObject({ value: { text: 'Pasta' } });
      expect(model.rows[1].cells[1]).toMatchObject({ value: { text: 'Butterchicken' } });
    });

    it('keeps each slot’s row to its own meal when the slots share a day', () => {
      const meals = new Map([
        [
          'child:signe',
          [entry('2026-09-28', 'Lunch', 'Rugbrød'), entry('2026-09-28', 'Dinner', 'Rejer')],
        ],
      ]);

      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.meal, { childId: 'signe', mealSlot: 'Dinner' }),
          row(PRINT_ROW_KIND.meal, { childId: 'signe', mealSlot: 'Lunch' }),
        ]),
        sources({ meals }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toMatchObject({ value: { text: 'Rejer' } });
      expect(model.rows[1].cells[0]).toMatchObject({ value: { text: 'Rugbrød' } });
    });

    it('marks a meal eaten at friends or family, or at a restaurant, with its own icon', () => {
      const meals = new Map([
        [
          'child:signe',
          [
            entry('2026-09-28', 'Dinner', 'Mormor', 'FriendsAndFamily'),
            entry('2026-09-29', 'Dinner', 'Pizzeria', 'Restaurant'),
            entry('2026-09-30', 'Dinner', 'Pasta'),
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.meal, { childId: 'signe', mealSlot: 'Dinner' })]),
        sources({ meals }),
        OPTIONS,
      );

      expect(model.rows[0].cells.slice(0, 3)).toEqual([
        { type: 'text', value: { text: 'Mormor', icon: '👪', color: null } },
        { type: 'text', value: { text: 'Pizzeria', icon: '🍽️', color: null } },
        { type: 'text', value: { text: 'Pasta', icon: null, color: null } },
      ]);
    });
  });

  describe('pickup rows', () => {
    const pickup = (overrides: Partial<PickupOccurrence>) =>
      ({
        assignee: { kind: 0, guardianId: 'guardian-1' },
        date: '2026-09-28',
        slot: 'DropOff',
        ...overrides,
      }) as PickupOccurrence;

    it('splits drop-off above and pick-up below, coloring guardians and labelling the other kinds', () => {
      const pickups = new Map([
        [
          'signe',
          [
            pickup({ assignee: { kind: 0, guardianId: 'dad' }, slot: 'DropOff' }),
            pickup({ assignee: { kind: 0, guardianId: 'mum' }, slot: 'PickUp' }),
            pickup({ assignee: { kind: 1 }, date: '2026-09-29', slot: 'DropOff' }),
            pickup({
              assignee: { kind: 2, siblingChildId: 'viggo' },
              date: '2026-09-29',
              slot: 'PickUp',
            }),
            pickup({
              assignee: { kind: 3, hostName: 'Emma', location: '', contactInfo: '' },
              date: '2026-09-30',
              slot: 'PickUp',
            }),
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.pickup, { childId: 'signe' })], {
          guardianColors: [{ guardianId: 'dad', color: '#2563eb' }],
        }),
        sources({ pickups }),
        OPTIONS,
      );
      const [monday, tuesday, wednesday, thursday] = model.rows[0].cells;

      expect(monday).toEqual({
        type: 'pickup',
        dropOff: { text: 'Far', icon: null, color: '#2563eb' },
        pickUp: { text: 'Mor', icon: null, color: null },
      });
      expect(tuesday).toMatchObject({ dropOff: { text: 'Alone' }, pickUp: { text: 'Viggo' } });
      // Only the pick-up is planned: the drop-off half stays blank for handwriting.
      expect(wednesday).toMatchObject({ dropOff: null, pickUp: { text: 'Playdate: Emma' } });
      expect(thursday).toEqual({ type: 'blank' });
    });

    it('prints a babysitter by name, or the babysitter label when the name no longer resolves', () => {
      const pickups = new Map([
        [
          'signe',
          [
            pickup({
              assignee: { kind: 4, guardianId: 'dad', babysitterId: 'b1', name: 'Anna' },
              slot: 'DropOff',
            }),
            pickup({
              assignee: { kind: 4, guardianId: 'dad', babysitterId: 'b2', name: '' },
              slot: 'PickUp',
            }),
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.pickup, { childId: 'signe' })]),
        sources({ pickups }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'pickup',
        dropOff: { text: 'Anna', icon: null, color: null },
        pickUp: { text: 'Babysitter', icon: null, color: null },
      });
    });

    it('prints an empty name for a guardian or sibling it has no name for, and the label for a nameless babysitter', () => {
      const pickups = new Map([
        [
          'signe',
          [
            pickup({ assignee: { kind: 0, guardianId: 'ghost' }, slot: 'PickUp' }),
            pickup({
              assignee: { kind: 2, siblingChildId: 'ghost' },
              date: '2026-09-29',
              slot: 'PickUp',
            }),
            pickup({
              assignee: { kind: 4, guardianId: 'dad', babysitterId: 'b3' },
              date: '2026-09-30',
              slot: 'PickUp',
            }),
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.pickup, { childId: 'signe' })]),
        sources({ pickups }),
        OPTIONS,
      );
      const [monday, tuesday, wednesday] = model.rows[0].cells;

      expect(monday).toEqual({
        type: 'pickup',
        dropOff: null,
        pickUp: { text: '', icon: null, color: null },
      });
      expect(tuesday).toEqual({
        type: 'pickup',
        dropOff: null,
        pickUp: { text: '', icon: null, color: null },
      });
      expect(wednesday).toEqual({
        type: 'pickup',
        dropOff: null,
        pickUp: { text: OPTIONS.labels.babysitter, icon: null, color: null },
      });
    });

    it('colors a babysitter by the guardian and babysitter pair', () => {
      const pickups = new Map([
        [
          'signe',
          [
            pickup({
              assignee: { kind: 4, guardianId: 'dad', babysitterId: 'b1', name: 'Anna' },
              slot: 'DropOff',
            }),
            // Same babysitter id on another guardian's list: a different babysitter.
            pickup({
              assignee: { kind: 4, guardianId: 'mum', babysitterId: 'b1', name: 'Jonas' },
              slot: 'PickUp',
            }),
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.pickup, { childId: 'signe' })], {
          guardianColors: [{ guardianId: 'dad', color: '#2563eb' }],
          babysitterColors: [{ guardianId: 'dad', babysitterId: 'b1', color: '#a855f7' }],
        }),
        sources({ pickups }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'pickup',
        dropOff: { text: 'Anna', icon: null, color: '#a855f7' },
        pickUp: { text: 'Jonas', icon: null, color: null },
      });
    });
  });

  describe('night duty rows', () => {
    // An empty note is left out of the entry, as the API may omit it.
    const planned = (date: string, responsible: object, note = ''): Night =>
      ({
        date,
        status: {
          kind: 2,
          entry: note ? { responsible, note } : { responsible },
          source: 'Pattern',
          scheduled: null,
        },
      }) as Night;

    it('prints who is on duty in their color, a babysitter, a sleepover and the note, leaving empty nights blank', () => {
      const nights = new Map<string, Night[]>([
        [
          'signe',
          [
            planned('2026-09-28', { kind: 0, guardianId: 'dad' }),
            planned('2026-09-29', { kind: 0, guardianId: 'mum' }, 'Screen night'),
            planned('2026-09-30', { kind: 1, guardianId: 'dad', babysitterId: 'b1', name: 'Anna' }),
            planned('2026-10-01', { kind: 1, guardianId: 'dad', babysitterId: 'b2' }),
            planned('2026-10-02', { kind: 2, hostName: 'Grandma Lis', location: '' }),
            planned('2026-10-03', { kind: 3 }, 'Movie night'),
            { date: '2026-10-04', status: { kind: 1, scheduled: null } },
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.nightDuty, { childId: 'signe' })], {
          guardianColors: [{ guardianId: 'dad', color: '#f97316' }],
          babysitterColors: [{ guardianId: 'dad', babysitterId: 'b1', color: '#a855f7' }],
        }),
        sources({ nights }),
        OPTIONS,
      );

      expect(model.rows[0].unavailable).toBe(false);
      expect(model.rows[0].cells).toEqual([
        { type: 'night', who: { text: 'Far', icon: null, color: '#f97316' }, note: null },
        { type: 'night', who: { text: 'Mor', icon: null, color: null }, note: 'Screen night' },
        { type: 'night', who: { text: 'Anna', icon: null, color: '#a855f7' }, note: null },
        { type: 'night', who: { text: 'Babysitter', icon: null, color: null }, note: null },
        {
          type: 'night',
          who: { text: 'Overnight: Grandma Lis', icon: null, color: null },
          note: null,
        },
        { type: 'night', who: null, note: 'Movie night' },
        { type: 'blank' },
      ]);
    });

    it('prints a guardian it has no name for as empty text, and a missing night blank', () => {
      const nights = new Map<string, Night[]>([
        ['signe', [planned('2026-09-28', { kind: 0, guardianId: 'stranger' })]],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.nightDuty, { childId: 'signe' })]),
        sources({ nights }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'night',
        who: { text: '', icon: null, color: null },
        note: null,
      });
      expect(model.rows[0].cells[1]).toEqual({ type: 'blank' });
    });

    it('prints a row without a child blank and a failed source as unavailable', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.nightDuty),
          row(PRINT_ROW_KIND.nightDuty, { childId: 'signe' }),
        ]),
        sources({ nights: new Map([['signe', null]]) }),
        OPTIONS,
      );

      expect(model.rows[0].unavailable).toBe(false);
      expect(model.rows[0].cells.every((c) => c.type === 'blank')).toBe(true);
      expect(model.rows[1].unavailable).toBe(true);
    });
  });

  describe('work location rows', () => {
    const stil: WorkLocation = {
      id: 'stil',
      name: 'Stil',
      icon: '🏢',
      color: '#0ea5e9',
      isArchived: false,
    };
    const randers: WorkLocation = {
      id: 'randers',
      name: 'Randers',
      icon: '🚆',
      color: '#f43f5e',
      isArchived: true,
    };
    const days: WorkDay[] = [
      { date: '2026-09-28', status: { kind: 2, location: stil, source: 'Pattern' } },
      { date: '2026-09-29', status: { kind: 2, location: randers, source: 'Override' } },
      { date: '2026-09-30', status: { kind: 1 } },
    ];

    it('marks only the days at the chosen location, archived locations included', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.workLocation, { guardianId: 'dad', workLocationId: 'stil' }),
          row(PRINT_ROW_KIND.workLocation, { guardianId: 'dad', workLocationId: 'randers' }),
        ]),
        sources({ workDays: new Map([['dad', days]]) }),
        OPTIONS,
      );

      expect(model.rows[0].cells.slice(0, 3)).toEqual([
        { type: 'mark' },
        { type: 'blank' },
        { type: 'blank' },
      ]);
      expect(model.rows[1].cells[1]).toEqual({ type: 'mark' });
    });

    it('without a location, prints each day’s location in the guardian’s color and leaves days off blank', () => {
      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.workLocation, { guardianId: 'dad' })], {
          guardianColors: [{ guardianId: 'dad', color: '#2563eb' }],
        }),
        sources({ workDays: new Map([['dad', days]]) }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'text',
        value: { text: 'Stil', icon: '🏢', color: '#2563eb' },
      });
      expect(model.rows[0].cells[2]).toEqual({ type: 'blank' });
    });
  });

  describe('calendar rows', () => {
    const occurrences = new Map([
      [
        'family',
        [
          occurrence({
            itemId: 'kor',
            title: 'Kor',
            startsAt: '2026-09-29T14:00:00Z',
            endsAt: '2026-09-29T15:00:00Z',
            assignedTo: 'signe',
          }),
          occurrence({
            itemId: 'dans',
            title: 'Dans',
            startsAt: '2026-09-30T15:35:00Z',
            endsAt: '2026-09-30T16:35:00Z',
            assignedTo: 'signe',
          }),
          occurrence({
            itemId: 'trip',
            title: 'Lejrtur',
            startsAt: '2026-09-29T22:00:00Z',
            endsAt: '2026-10-01T22:00:00Z',
            isAllDay: true,
          }),
          occurrence({
            itemId: 'trash',
            title: 'Skraldespand ud',
            startsAt: '2026-10-01T05:00:00Z',
            endsAt: '2026-10-01T06:00:00Z',
          }),
          occurrence({
            itemId: 'affald',
            kind: 'Task',
            title: 'Affald + pant',
            dueAt: '2026-09-28T16:00:00Z',
            assignedTo: 'viggo',
          }),
          occurrence({
            itemId: 'lektier',
            kind: 'Task',
            title: 'Lektier',
            dueAt: '2026-10-01T16:00:00Z',
            assignedTo: 'viggo',
          }),
          occurrence({
            itemId: 'routine',
            kind: 'Task',
            title: 'Brush',
            parentTitle: 'Morgenrutine',
            subtaskId: 's1',
            startsAt: '2026-09-28T05:00:00Z',
            assignedTo: 'viggo',
          }),
          occurrence({
            itemId: 'routine',
            kind: 'Task',
            title: 'Dress',
            parentTitle: 'Morgenrutine',
            subtaskId: 's2',
            startsAt: '2026-09-28T05:10:00Z',
            assignedTo: 'viggo',
          }),
        ],
      ],
      ['private', null],
    ]);

    it('marks days with an occurrence matching the title filter, case-insensitively', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.calendarMarker, { calendarIds: ['family'], titleFilter: 'SKRALD' }),
        ]),
        sources({ occurrences }),
        OPTIONS,
      );

      expect(model.rows[0].cells.map((c) => c.type)).toEqual([
        'blank',
        'blank',
        'blank',
        'mark',
        'blank',
        'blank',
        'blank',
      ]);
    });

    it('lists an assignee’s events with local start times, all-day items first, spanning their days', () => {
      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family'], showTime: true })]),
        sources({ occurrences }),
        OPTIONS,
      );
      const [, tuesday, wednesday, thursday, friday] = model.rows[0].cells;

      expect(tuesday).toEqual({
        type: 'list',
        items: [{ time: '16:00', text: 'Kor', assignee: null, subtasks: [] }],
        overflow: 0,
      });
      // The all-day trip covers Wed and Thu (end is exclusive) and sorts before timed items.
      expect(wednesday).toMatchObject({
        items: [
          { text: 'Lejrtur', time: null },
          { text: 'Dans', time: '17:35' },
        ],
      });
      // Events rows list every occurrence, tasks included (Viggo's homework is due at 18:00).
      expect(thursday).toMatchObject({
        items: [
          { text: 'Lejrtur' },
          { text: 'Skraldespand ud', time: '07:00' },
          { text: 'Lektier', time: '18:00' },
        ],
      });
      expect(friday).toEqual({ type: 'blank' });
    });

    it('lists items starting at the same time by name', () => {
      const at = (itemId: string, title: string) =>
        occurrence({
          itemId,
          title,
          startsAt: '2026-09-29T14:00:00Z',
          endsAt: '2026-09-29T15:00:00Z',
        });
      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family'] })]),
        sources({
          occurrences: new Map([
            ['family', [at('svoem', 'Svømning'), at('bad', 'Badminton'), at('kor', 'kor')]],
          ]),
        }),
        OPTIONS,
      );

      expect(model.rows[0].cells[1]).toMatchObject({
        items: [{ text: 'Badminton' }, { text: 'kor' }, { text: 'Svømning' }],
      });
    });

    it('filters by assignee and shows the assignee’s name when asked', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.calendarEvents, {
            calendarIds: ['family'],
            assignedToId: 'signe',
            showAssignee: true,
          }),
        ]),
        sources({ occurrences }),
        OPTIONS,
      );

      expect(model.rows[0].cells[1]).toEqual({
        type: 'list',
        items: [{ time: null, text: 'Kor', assignee: 'Signe', subtasks: [] }],
        overflow: 0,
      });
      expect(model.rows[0].cells[2]).toMatchObject({ items: [{ text: 'Dans' }] });
    });

    it('caps a cell at maxItems and reports the rest as overflow', () => {
      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family'], maxItems: 1 })]),
        sources({ occurrences }),
        OPTIONS,
      );

      expect(model.rows[0].cells[2]).toMatchObject({ items: [{ text: 'Lejrtur' }], overflow: 1 });
    });

    it('checklists keep only tasks, grouping a routine’s subtasks under its parent title', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.taskChecklist, { calendarIds: ['family'], assignedToId: 'viggo' }),
        ]),
        sources({ occurrences }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'checklist',
        items: [
          { text: 'Morgenrutine', subtasks: [] },
          { text: 'Affald + pant', subtasks: [] },
        ],
        overflow: 0,
      });
      expect(model.rows[0].cells[3]).toEqual({
        type: 'checklist',
        items: [{ text: 'Lektier', subtasks: [] }],
        overflow: 0,
      });
      expect(model.rows[0].cells[1]).toEqual({ type: 'blank' });
    });

    it('lists a routine’s subtasks under its parent title in checklists when asked', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.taskChecklist, { calendarIds: ['family'], assignedToId: 'viggo' }),
        ]),
        sources({ occurrences }),
        { ...OPTIONS, includeSubtasks: true },
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'checklist',
        items: [
          { text: 'Morgenrutine', subtasks: ['Brush', 'Dress'] },
          { text: 'Affald + pant', subtasks: [] },
        ],
        overflow: 0,
      });
    });

    it('prints a routine once in events rows, timed by its first subtask', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.calendarEvents, {
            calendarIds: ['family'],
            assignedToId: 'viggo',
            showTime: true,
          }),
        ]),
        sources({ occurrences }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'list',
        items: [
          { time: '07:00', text: 'Morgenrutine', assignee: null, subtasks: [] },
          { time: '18:00', text: 'Affald + pant', assignee: null, subtasks: [] },
        ],
        overflow: 0,
      });
    });

    it('lists a routine’s subtasks under its parent title in events rows when asked', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family'], assignedToId: 'viggo' }),
        ]),
        sources({ occurrences }),
        { ...OPTIONS, includeSubtasks: true },
      );

      expect(model.rows[0].cells[0]).toMatchObject({
        items: [
          { text: 'Morgenrutine', subtasks: ['Brush', 'Dress'] },
          { text: 'Affald + pant', subtasks: [] },
        ],
      });
    });

    it('counts a routine with its subtasks as one item against maxItems', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.taskChecklist, {
            calendarIds: ['family'],
            assignedToId: 'viggo',
            maxItems: 1,
          }),
        ]),
        sources({ occurrences }),
        { ...OPTIONS, includeSubtasks: true },
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'checklist',
        items: [{ text: 'Morgenrutine', subtasks: ['Brush', 'Dress'] }],
        overflow: 1,
      });
    });

    it('keeps two different tasks that share a title as two tick boxes', () => {
      const twins = new Map([
        [
          'family',
          [
            occurrence({
              itemId: 'a',
              kind: 'Task',
              title: 'Støvsug',
              dueAt: '2026-09-28T08:00:00Z',
            }),
            occurrence({
              itemId: 'b',
              kind: 'Task',
              title: 'Støvsug',
              dueAt: '2026-09-28T15:00:00Z',
            }),
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.taskChecklist, { calendarIds: ['family'] })]),
        sources({ occurrences: twins }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'checklist',
        items: [
          { text: 'Støvsug', subtasks: [] },
          { text: 'Støvsug', subtasks: [] },
        ],
        overflow: 0,
      });
    });

    it('mixes tasks and appointments in an agenda row, timing only appointments', () => {
      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.calendarAgenda, { calendarIds: ['family'] })]),
        sources({ occurrences }),
        OPTIONS,
      );

      expect(model.rows[0].cells[3]).toEqual({
        type: 'agenda',
        items: [
          { type: 'appointment', time: null, text: 'Lejrtur', subtasks: [] },
          { type: 'appointment', time: '07:00', text: 'Skraldespand ud', subtasks: [] },
          { type: 'task', time: null, text: 'Lektier', subtasks: [] },
        ],
        overflow: 0,
      });
    });

    it('filters an agenda row by assignee, groups routines and caps at maxItems', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.calendarAgenda, {
            calendarIds: ['family'],
            assignedToId: 'viggo',
            maxItems: 1,
          }),
        ]),
        sources({ occurrences }),
        { ...OPTIONS, includeSubtasks: true },
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'agenda',
        items: [{ type: 'task', time: null, text: 'Morgenrutine', subtasks: ['Brush', 'Dress'] }],
        overflow: 1,
      });
      expect(model.rows[0].cells[1]).toEqual({ type: 'blank' });
    });

    it('counts an item once when two of the row’s calendars return it', () => {
      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family', 'copy'] })]),
        sources({ occurrences: new Map([...occurrences, ['copy', occurrences.get('family')!]]) }),
        OPTIONS,
      );

      expect(model.rows[0].cells[1]).toMatchObject({ items: [{ text: 'Kor' }] });
    });

    it('prints a calendar row without calendars as available and blank', () => {
      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.calendarEvents)]),
        sources({ occurrences }),
        OPTIONS,
      );

      expect(model.rows[0].unavailable).toBe(false);
      expect(model.rows[0].cells).toEqual(Array(7).fill({ type: 'blank' }));
    });

    it('keeps events out of a task checklist that has no assignee filter', () => {
      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.taskChecklist, { calendarIds: ['family'] })]),
        sources({ occurrences }),
        OPTIONS,
      );
      const [, tuesday, wednesday] = model.rows[0].cells;

      expect(tuesday).toEqual({ type: 'blank' });
      expect(wednesday).toEqual({ type: 'blank' });
    });

    it('ignores the title filter in a task checklist', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.taskChecklist, {
            calendarIds: ['family'],
            assignedToId: 'viggo',
            titleFilter: 'zzz',
          }),
        ]),
        sources({ occurrences }),
        OPTIONS,
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'checklist',
        items: [
          { text: 'Morgenrutine', subtasks: [] },
          { text: 'Affald + pant', subtasks: [] },
        ],
        overflow: 0,
      });
    });

    it('filters an events row by title, tasks included, and lists the matches in time order', () => {
      const mixed = new Map([
        [
          'family',
          [
            occurrence({
              itemId: 'kor',
              title: 'Kor',
              startsAt: '2026-09-29T14:00:00Z',
              endsAt: '2026-09-29T15:00:00Z',
            }),
            occurrence({
              itemId: 'svoem',
              title: 'Svømning',
              startsAt: '2026-09-29T13:00:00Z',
              endsAt: '2026-09-29T14:00:00Z',
            }),
            occurrence({
              itemId: 'ovelse',
              kind: 'Task',
              title: 'Kor-øvelse',
              dueAt: '2026-09-29T10:00:00Z',
            }),
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.calendarEvents, {
            calendarIds: ['family'],
            titleFilter: 'KOR',
            showTime: true,
          }),
        ]),
        sources({ occurrences: mixed }),
        OPTIONS,
      );

      expect(model.rows[0].cells[1]).toEqual({
        type: 'list',
        items: [
          { time: '12:00', text: 'Kor-øvelse', assignee: null, subtasks: [] },
          { time: '16:00', text: 'Kor', assignee: null, subtasks: [] },
        ],
        overflow: 0,
      });
    });

    it('reports no overflow when maxItems is larger than the item count', () => {
      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family'], maxItems: 5 })]),
        sources({ occurrences }),
        OPTIONS,
      );
      const wednesday = model.rows[0].cells[2];

      expect(wednesday).toMatchObject({ type: 'list', overflow: 0 });
      expect((wednesday as { items: unknown[] }).items).toHaveLength(2);
    });

    it('keeps two subtasks of a routine that start at the same time', () => {
      const same = new Map([
        [
          'family',
          [
            occurrence({
              itemId: 'routine',
              kind: 'Task',
              title: 'Brush',
              parentTitle: 'Morgenrutine',
              subtaskId: 's1',
              startsAt: '2026-09-28T05:00:00Z',
            }),
            occurrence({
              itemId: 'routine',
              kind: 'Task',
              title: 'Dress',
              parentTitle: 'Morgenrutine',
              subtaskId: 's2',
              startsAt: '2026-09-28T05:00:00Z',
            }),
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family'] })]),
        sources({ occurrences: same }),
        { ...OPTIONS, includeSubtasks: true },
      );

      expect(model.rows[0].cells[0]).toEqual({
        type: 'list',
        items: [{ time: null, text: 'Morgenrutine', assignee: null, subtasks: ['Brush', 'Dress'] }],
        overflow: 0,
      });
    });

    describe('an event that spans two days', () => {
      const spanning = new Map([
        [
          'family',
          [
            occurrence({
              itemId: 'sleepover',
              title: 'Overnatning',
              startsAt: '2026-09-29T14:00:00Z',
              endsAt: '2026-09-30T08:00:00Z',
            }),
          ],
        ],
      ]);

      it('shows its start time on the first day only in an events row', () => {
        const model = assembleWeekPlan(
          template([
            row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family'], showTime: true }),
          ]),
          sources({ occurrences: spanning }),
          OPTIONS,
        );

        expect(model.rows[0].cells[1]).toMatchObject({
          items: [{ text: 'Overnatning', time: '16:00' }],
        });
        expect(model.rows[0].cells[2]).toMatchObject({
          items: [{ text: 'Overnatning', time: null }],
        });
      });

      it('shows its start time on the first day only in an agenda row', () => {
        const model = assembleWeekPlan(
          template([row(PRINT_ROW_KIND.calendarAgenda, { calendarIds: ['family'] })]),
          sources({ occurrences: spanning }),
          OPTIONS,
        );

        expect(model.rows[0].cells[1]).toMatchObject({
          items: [{ text: 'Overnatning', time: '16:00' }],
        });
        expect(model.rows[0].cells[2]).toMatchObject({
          items: [{ text: 'Overnatning', time: null }],
        });
      });
    });

    it('lists an all-day event before a timed one even when it starts later in the day', () => {
      const late = new Map([
        [
          'family',
          [
            occurrence({
              itemId: 'timed',
              title: 'Morgenmøde',
              startsAt: '2026-09-30T06:00:00Z',
              endsAt: '2026-09-30T07:00:00Z',
            }),
            occurrence({
              itemId: 'allday',
              title: 'Temadag',
              isAllDay: true,
              startsAt: '2026-09-30T20:00:00Z',
              endsAt: '2026-09-30T21:00:00Z',
            }),
          ],
        ],
      ]);

      const model = assembleWeekPlan(
        template([row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family'] })]),
        sources({ occurrences: late }),
        OPTIONS,
      );

      expect(model.rows[0].cells[2]).toMatchObject({
        items: [{ text: 'Temadag' }, { text: 'Morgenmøde' }],
      });
    });
  });

  describe('rows still being built', () => {
    it('prints rows without a source yet as blank, not as unavailable', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.pickup),
          row(PRINT_ROW_KIND.workLocation),
          row(PRINT_ROW_KIND.meal, { mealSlot: 'Dinner' }),
        ]),
        sources(),
        OPTIONS,
      );

      expect(model.rows.map((r) => r.unavailable)).toEqual([false, false, false]);
      expect(model.rows[0].cells).toEqual(Array(7).fill({ type: 'blank' }));
    });
  });

  describe('unavailable sources', () => {
    it('marks only the rows whose source failed, leaving the rest of the sheet intact', () => {
      const model = assembleWeekPlan(
        template([
          row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['private'] }),
          row(PRINT_ROW_KIND.pickup, { childId: 'gone' }),
          row(PRINT_ROW_KIND.workLocation, { guardianId: 'stranger' }),
          row(PRINT_ROW_KIND.meal, { childId: 'gone', mealSlot: 'Dinner' }),
          row(PRINT_ROW_KIND.blank),
        ]),
        sources({ occurrences: new Map([['private', null]]), pickups: new Map([['gone', null]]) }),
        OPTIONS,
      );

      expect(model.rows.map((r) => r.unavailable)).toEqual([true, true, true, true, false]);
      expect(model.rows[0].cells).toEqual(Array(7).fill({ type: 'blank' }));
    });
  });
});
