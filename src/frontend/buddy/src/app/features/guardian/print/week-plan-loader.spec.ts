import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { CalendarsService } from '../../../core/calendars.service';
import { GuardiansService } from '../../../core/guardians.service';
import { MealplansService } from '../../../core/mealplans.service';
import { NightDutyService } from '../../../core/night-duty.service';
import { PickupsService } from '../../../core/pickups.service';
import {
  PRINT_ROW_KIND,
  PrintTemplate,
  PrintTemplateRow,
  emptyRow,
} from '../../../core/print-templates.service';
import { WorkLocationsService } from '../../../core/work-locations.service';
import { WeekPlanLoader } from './week-plan-loader';
import { disableFeatures } from '../../../../testing/features-fixture';

describe('WeekPlanLoader', () => {
  function row(
    kind: PrintTemplateRow['kind'],
    overrides: Partial<PrintTemplateRow>,
  ): PrintTemplateRow {
    return { ...emptyRow(kind, 'Row'), ...overrides };
  }

  function template(rows: PrintTemplateRow[]): PrintTemplate {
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
    };
  }

  function setup() {
    const calendars = {
      listOccurrences: vi.fn(async (id: string) =>
        id === 'private' ? Promise.reject(new Error('404')) : [],
      ),
    };
    const mealplans = { listMealPlan: vi.fn(async () => []) };
    const pickups = { listSchedule: vi.fn(async () => []) };
    const workLocations = { listWorkDays: vi.fn(async () => []) };
    const nightDuty = {
      listNights: vi.fn(async (id: string) =>
        id === 'ida' ? Promise.reject(new Error('404')) : [],
      ),
    };
    const guardians = {
      listMyChildren: vi.fn(async () => [
        { id: 'signe', name: { givenName: 'Signe', familyName: 'X' } },
      ]),
      listChildGuardians: vi.fn(async () => [
        { id: 'dad', name: { givenName: 'Anders', familyName: 'X' }, callingName: 'Far' },
        { id: 'mum', name: { givenName: 'Mette', familyName: 'X' }, callingName: '' },
      ]),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: CalendarsService, useValue: calendars },
        { provide: MealplansService, useValue: mealplans },
        { provide: PickupsService, useValue: pickups },
        { provide: WorkLocationsService, useValue: workLocations },
        { provide: NightDutyService, useValue: nightDuty },
        { provide: GuardiansService, useValue: guardians },
      ],
    });

    return {
      loader: TestBed.inject(WeekPlanLoader),
      calendars,
      mealplans,
      pickups,
      workLocations,
      nightDuty,
      guardians,
    };
  }

  it('fetches each source once for the seven-day range, however many rows name it', async () => {
    const { loader, calendars, mealplans, pickups, workLocations, nightDuty } = setup();

    const sources = await loader.load(
      template([
        row(PRINT_ROW_KIND.calendarMarker, { calendarIds: ['family'] }),
        row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['family', 'school'] }),
        row(PRINT_ROW_KIND.taskChecklist, { calendarIds: ['school'] }),
        row(PRINT_ROW_KIND.pickup, { childId: 'signe' }),
        row(PRINT_ROW_KIND.pickup, { childId: 'signe' }),
        row(PRINT_ROW_KIND.workLocation, { guardianId: 'dad', workLocationId: 'stil' }),
        row(PRINT_ROW_KIND.workLocation, { guardianId: 'dad' }),
        row(PRINT_ROW_KIND.meal, { childId: 'signe', mealSlot: 'Dinner' }),
        row(PRINT_ROW_KIND.meal, { childId: 'signe', mealSlot: 'Lunch' }),
        row(PRINT_ROW_KIND.meal, { mealGroupId: 'fam', mealSlot: 'Dinner' }),
        row(PRINT_ROW_KIND.nightDuty, { childId: 'signe' }),
        row(PRINT_ROW_KIND.nightDuty, { childId: 'signe' }),
        row(PRINT_ROW_KIND.nightDuty, { childId: 'ida' }),
        row(PRINT_ROW_KIND.nightDuty, {}),
        row(PRINT_ROW_KIND.blank, {}),
      ]),
      '2026-10-04',
    );

    expect(calendars.listOccurrences.mock.calls).toEqual([
      ['family', '2026-10-04', '2026-10-10'],
      ['school', '2026-10-04', '2026-10-10'],
    ]);
    expect(pickups.listSchedule).toHaveBeenCalledTimes(1);
    expect(pickups.listSchedule).toHaveBeenCalledWith('signe', '2026-10-04', '2026-10-10');
    expect(workLocations.listWorkDays).toHaveBeenCalledTimes(1);
    expect(nightDuty.listNights.mock.calls).toEqual([
      ['signe', '2026-10-04', '2026-10-10'],
      ['ida', '2026-10-04', '2026-10-10'],
    ]);
    expect(sources.nights.get('signe')).toEqual([]);
    expect(sources.nights.get('ida')).toBeNull();
    expect(mealplans.listMealPlan.mock.calls).toEqual([
      [{ kind: 'family', childId: 'signe' }, '2026-10-04', '2026-10-10'],
      [
        { kind: 'group', groupId: 'fam', groupName: '', accessTier: 'None' },
        '2026-10-04',
        '2026-10-10',
      ],
    ]);
  });

  it('fetches nights only for the children of night duty rows', async () => {
    const { loader, nightDuty } = setup();

    await loader.load(
      template([
        row(PRINT_ROW_KIND.pickup, { childId: 'viggo' }),
        row(PRINT_ROW_KIND.meal, { childId: 'ida', mealSlot: 'Dinner' }),
        row(PRINT_ROW_KIND.nightDuty, { childId: 'signe' }),
      ]),
      '2026-10-04',
    );

    expect(nightDuty.listNights.mock.calls).toEqual([['signe', '2026-10-04', '2026-10-10']]);
  });

  it('does not fetch a meal row that names neither a child nor a group', async () => {
    const { loader, mealplans } = setup();

    const sources = await loader.load(
      template([row(PRINT_ROW_KIND.meal, { mealSlot: 'Dinner' })]),
      '2026-10-04',
    );

    expect(mealplans.listMealPlan).not.toHaveBeenCalled();
    expect(sources.meals.size).toBe(0);
  });

  it('reads work days only from work location rows', async () => {
    const { loader, pickups, workLocations } = setup();

    const sources = await loader.load(
      template([row(PRINT_ROW_KIND.pickup, { childId: 'signe', guardianId: 'stray' })]),
      '2026-10-04',
    );

    expect(pickups.listSchedule).toHaveBeenCalledTimes(1);
    expect(pickups.listSchedule).toHaveBeenCalledWith('signe', '2026-10-04', '2026-10-10');
    expect(workLocations.listWorkDays).not.toHaveBeenCalled();
    expect(sources.workDays.size).toBe(0);
  });

  it('reads calendars only from calendar row kinds', async () => {
    const { loader, calendars } = setup();

    const sources = await loader.load(
      template([row(PRINT_ROW_KIND.pickup, { childId: 'signe', calendarIds: ['stray'] })]),
      '2026-10-04',
    );

    expect(calendars.listOccurrences).not.toHaveBeenCalled();
    expect(sources.occurrences.size).toBe(0);
  });

  it('does not fetch calendars for a calendar row that has none', async () => {
    const { loader, calendars } = setup();

    const sources = await loader.load(
      template([row(PRINT_ROW_KIND.calendarEvents, {})]),
      '2026-10-04',
    );

    expect(calendars.listOccurrences).not.toHaveBeenCalled();
    expect(sources.occurrences.size).toBe(0);
  });

  it('turns a failed source into null and keeps the others', async () => {
    const { loader } = setup();

    const sources = await loader.load(
      template([row(PRINT_ROW_KIND.calendarEvents, { calendarIds: ['private', 'family'] })]),
      '2026-10-04',
    );

    expect(sources.occurrences.get('private')).toBeNull();
    expect(sources.occurrences.get('family')).toEqual([]);
  });

  it("collects children's given names and the names children use for their guardians", async () => {
    const { loader } = setup();

    const sources = await loader.load(template([]), '2026-10-04');

    expect([...sources.names]).toEqual([
      ['signe', 'Signe'],
      ['dad', 'Far'],
      ['mum', 'Mette'],
    ]);
  });

  it('still loads the sheet when names fail', async () => {
    const { loader, guardians } = setup();
    guardians.listMyChildren.mockRejectedValue(new Error('500'));

    const sources = await loader.load(template([]), '2026-10-04');

    expect(sources.names.size).toBe(0);
  });

  it("prints a disabled feature's rows from an empty source instead of fetching them", async () => {
    disableFeatures('mealplans', 'pickups', 'workLocations', 'nightDuty');
    const { loader, mealplans, pickups, workLocations, nightDuty } = setup();

    const sources = await loader.load(
      template([
        row(PRINT_ROW_KIND.meal, { childId: 'signe', mealSlot: 'Dinner' }),
        row(PRINT_ROW_KIND.pickup, { childId: 'signe' }),
        row(PRINT_ROW_KIND.workLocation, { guardianId: 'dad' }),
        row(PRINT_ROW_KIND.nightDuty, { childId: 'signe' }),
      ]),
      '2026-10-04',
    );

    expect(nightDuty.listNights).not.toHaveBeenCalled();
    expect(sources.nights.get('signe')).toEqual([]);
    expect(mealplans.listMealPlan).not.toHaveBeenCalled();
    expect(pickups.listSchedule).not.toHaveBeenCalled();
    expect(workLocations.listWorkDays).not.toHaveBeenCalled();
    // Empty, not null: the rows print blank rather than marked unavailable.
    expect([...sources.meals.values()]).toEqual([[]]);
    expect(sources.pickups.get('signe')).toEqual([]);
    expect(sources.workDays.get('dad')).toEqual([]);
  });
});
