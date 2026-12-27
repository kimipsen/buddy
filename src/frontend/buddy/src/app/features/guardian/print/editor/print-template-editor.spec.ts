import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BabysittersService } from '../../../../core/babysitters.service';
import { CalendarsService } from '../../../../core/calendars.service';
import { GuardiansService } from '../../../../core/guardians.service';
import { GroupsService } from '../../../../core/groups.service';
import {
  PRINT_ROW_KIND,
  PrintTemplate,
  PrintTemplatesService,
  emptyRow,
} from '../../../../core/print-templates.service';
import { CurrentUser, UsersService } from '../../../../core/users.service';
import { WorkLocationsService } from '../../../../core/work-locations.service';
import { WeekPlanLoader } from '../week-plan-loader';
import { WeekPlanSources } from '../week-plan-model';
import { PrintTemplateEditor } from './print-template-editor';
import { disableFeatures } from '../../../../../testing/features-fixture';
import { FlatOccurrence, nestOccurrence } from '../../../../../testing/occurrence-fixture';
import { CalendarItemOccurrence } from '../../../../core/calendars.service';
import { Night } from '../../../../core/night-duty.service';
import { PickupOccurrence } from '../../../../core/pickups.service';

describe('PrintTemplateEditor', () => {
  const template: PrintTemplate = {
    id: 't-1',
    ownerUserId: 'me',
    ownerGroupId: null,
    name: 'Ugeplan',
    paperSize: 'A4',
    defaultStartWeekday: 'Monday',
    showWeekNumber: true,
    rows: [{ ...emptyRow(PRINT_ROW_KIND.pickup, 'Hente'), childId: 'signe' }],
    guardianColors: [],
    babysitterColors: [],
  };

  async function settle(fixture: { detectChanges: () => void }): Promise<void> {
    for (let i = 0; i < 5; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    fixture.detectChanges();
  }

  function button(root: HTMLElement, text: string): HTMLButtonElement {
    return Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === text)!;
  }

  function choose(select: HTMLSelectElement, label: string): void {
    const option = Array.from(select.options).find((o) => o.textContent?.trim() === label);
    expect(option, `option "${label}"`).toBeTruthy();
    select.value = option!.value;
    select.dispatchEvent(new Event('change'));
  }

  // Fills in what setup() provides by default; every field replaces its default.
  interface Fixtures {
    children?: object[];
    groups?: object[];
    calendars?: object[];
    childGuardians?: object[];
    // The locations getSchedule returns, by guardian id.
    locations?: Record<string, object[]>;
    myBabysitters?: object[];
    childBabysitters?: object[];
    loadSources?: () => Promise<WeekPlanSources>;
  }

  const randers = {
    id: 'randers',
    name: 'Randers',
    icon: '🚆',
    color: '#f43f5e',
    isArchived: false,
  };

  function emptySources(): WeekPlanSources {
    return {
      meals: new Map(),
      pickups: new Map(),
      workDays: new Map(),
      nights: new Map(),
      occurrences: new Map(),
      names: new Map(),
    };
  }

  // The suite fakes Date; the preview starts on the first Monday on or after "today".
  function useWeek(iso: string): void {
    vi.setSystemTime(new Date(`${iso}T09:00:00`));
  }

  function rowsOf(templates: { replaceRows: { mock: { lastCall?: unknown[] } } }) {
    return templates.replaceRows.mock.lastCall![1] as PrintTemplate['rows'];
  }

  async function settleSave(fixture: { detectChanges: () => void }, root: HTMLElement) {
    button(root, 'Save').click();
    await settle(fixture);
  }

  // The <p> the template renders next to Save for the first problem, or null without one.
  function footerProblem(root: HTMLElement): string | null {
    const next = button(root, 'Save').nextElementSibling;
    return next?.matches('p:not([role])') ? next.textContent!.trim() : null;
  }

  function optionTexts(select: HTMLSelectElement | null): (string | undefined)[] {
    expect(select, 'select').toBeTruthy();
    return Array.from(select!.options).map((o) => o.textContent?.trim());
  }

  function chooseIn(root: HTMLElement, selector: string, label: string): void {
    const select = root.querySelector<HTMLSelectElement>(selector);
    expect(select, selector).toBeTruthy();
    choose(select!, label);
  }

  function setText(root: HTMLElement, selector: string, value: string, index = 0): void {
    const input = root.querySelectorAll<HTMLInputElement>(selector)[index];
    expect(input, selector).toBeTruthy();
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function calendarSwitch(root: HTMLElement, name: string): HTMLButtonElement {
    return root.querySelector<HTMLButtonElement>(`button[role="switch"][aria-label="${name}"]`)!;
  }

  function rowLabels(root: HTMLElement): string[] {
    return Array.from(root.querySelectorAll<HTMLInputElement>('input[id^="row-label-"]')).map(
      (i) => i.value,
    );
  }

  // One flag per row: whether it shows the "refers to something you can't see" note.
  function staleFlags(root: HTMLElement): boolean[] {
    return Array.from(root.querySelectorAll('ol > li')).map((li) =>
      li.textContent!.includes('Refers to something you can’t see.'),
    );
  }

  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true }),
  );
  afterEach(() => vi.useRealTimers());

  async function setup(initial: PrintTemplate = template, fixtures: Fixtures = {}) {
    const templates = {
      get: vi.fn(async () => initial),
      rename: vi.fn(async (_id: string, name: string) => ({ ...initial, name })),
      updateLayout: vi.fn(async (_id: string, layout: object) => ({ ...initial, ...layout })),
      replaceRows: vi.fn(async (_id: string, rows: PrintTemplate['rows']) => ({
        ...initial,
        rows,
      })),
      replaceColors: vi.fn(
        async (_id: string, guardianColors: PrintTemplate['guardianColors']) => ({
          ...initial,
          guardianColors,
        }),
      ),
      replaceBabysitterColors: vi.fn(
        async (_id: string, babysitterColors: PrintTemplate['babysitterColors']) => ({
          ...initial,
          babysitterColors,
        }),
      ),
      delete: vi.fn(async () => undefined),
    };
    const loader = {
      load: vi.fn(async () => (fixtures.loadSources ?? (async () => emptySources()))()),
    };

    await TestBed.configureTestingModule({
      imports: [PrintTemplateEditor],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ templateId: 't-1' }) } },
        },
        { provide: PrintTemplatesService, useValue: templates },
        { provide: WeekPlanLoader, useValue: loader },
        {
          provide: GuardiansService,
          useValue: {
            listMyChildren: vi.fn(
              async () =>
                fixtures.children ?? [
                  { id: 'signe', name: { givenName: 'Signe', familyName: 'X' } },
                ],
            ),
            listChildGuardians: vi.fn(
              async () =>
                fixtures.childGuardians ?? [
                  { id: 'me', name: { givenName: 'Ida', familyName: 'X' } },
                  { id: 'mum', name: { givenName: 'Mor', familyName: 'X' } },
                ],
            ),
          },
        },
        {
          provide: CalendarsService,
          useValue: {
            listMyCalendars: vi.fn(
              async () =>
                fixtures.calendars ?? [
                  { id: 'school', name: 'Skole', icon: '🏫', role: 'Owner' },
                  { id: 'family', name: 'Familie', icon: '📅', role: 'Owner' },
                  { id: 'work', name: 'Arbejde', icon: '💼', role: 'Owner' },
                ],
            ),
          },
        },
        {
          provide: GroupsService,
          useValue: { listMyGroups: vi.fn(async () => fixtures.groups ?? []) },
        },
        {
          provide: BabysittersService,
          useValue: {
            listMine: vi.fn(
              async () =>
                fixtures.myBabysitters ?? [
                  { id: 'b-mette', name: 'Mette', contactInfo: '', isArchived: false },
                  { id: 'b-old', name: 'Gammel', contactInfo: '', isArchived: true },
                ],
            ),
            // The child's list repeats the guardian's own babysitters.
            listForChild: vi.fn(
              async () =>
                fixtures.childBabysitters ?? [
                  { guardianId: 'mum', id: 'b-jonas', name: 'Jonas', contactInfo: '' },
                  { guardianId: 'me', id: 'b-mette', name: 'Mette', contactInfo: '' },
                ],
            ),
          },
        },
        {
          provide: WorkLocationsService,
          useValue: {
            getSchedule: vi.fn(async (id: string) => ({
              guardianId: id,
              locations: fixtures.locations
                ? (fixtures.locations[id] ?? [])
                : id === 'mum'
                  ? [randers]
                  : [],
              pattern: { cycleWeeks: 1, anchorMonday: '2026-09-28', days: [] },
            })),
          },
        },
        {
          provide: UsersService,
          useValue: {
            ensureCurrentUser: vi.fn(
              async () =>
                ({ id: 'me', name: { givenName: 'Ida', familyName: 'X' } }) as CurrentUser,
            ),
            timeZoneId: () => 'Europe/Copenhagen',
          },
        },
      ],
    }).compileComponents();

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PrintTemplateEditor);
    await settle(fixture);

    return { fixture, templates, loader, navigate, root: fixture.nativeElement as HTMLElement };
  }

  it('loads the template into the draft and renders a live preview', async () => {
    const { fixture, root, loader } = await setup();

    expect(root.querySelector<HTMLInputElement>('#template-name')!.value).toBe('Ugeplan');
    expect(root.querySelector('app-week-plan-sheet')).toBeTruthy();

    await vi.advanceTimersByTimeAsync(500);
    await settle(fixture);
    expect(loader.load).toHaveBeenCalled();
  });

  it('saves only what changed: a rename sends no rows, layout or colors', async () => {
    const { fixture, root, templates } = await setup();

    const name = root.querySelector<HTMLInputElement>('#template-name')!;
    name.value = 'Skoleuge';
    name.dispatchEvent(new Event('input'));
    await settle(fixture);
    button(root, 'Save').click();
    await settle(fixture);

    expect(templates.rename).toHaveBeenCalledWith('t-1', 'Skoleuge');
    expect(templates.updateLayout).not.toHaveBeenCalled();
    expect(templates.replaceRows).not.toHaveBeenCalled();
    expect(templates.replaceColors).not.toHaveBeenCalled();
    expect(templates.replaceBabysitterColors).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Template saved.');
  });

  it('hides "Template saved." again as soon as the draft changes', async () => {
    const { fixture, root } = await setup();
    const name = root.querySelector<HTMLInputElement>('#template-name')!;

    name.value = 'Skoleuge';
    name.dispatchEvent(new Event('input'));
    await settle(fixture);
    button(root, 'Save').click();
    await settle(fixture);
    expect(root.textContent).toContain('Template saved.');

    Array.from(root.querySelectorAll<HTMLButtonElement>('[role="radio"]'))
      .find((b) => b.textContent?.trim() === 'A3')!
      .click();
    await settle(fixture);
    expect(root.textContent).not.toContain('Template saved.');
  });

  it('collapses quick edits into one preview reload', async () => {
    const { fixture, root, loader } = await setup();
    await vi.advanceTimersByTimeAsync(500);
    await settle(fixture);
    const before = loader.load.mock.calls.length;

    choose(root.querySelector<HTMLSelectElement>('#new-row-kind')!, 'Blank');
    button(root, 'Add row').click();
    await settle(fixture);
    button(root, 'Add row').click();
    await settle(fixture);
    expect(loader.load.mock.calls.length).toBe(before);

    await vi.advanceTimersByTimeAsync(500);
    await settle(fixture);
    expect(loader.load.mock.calls.length).toBe(before + 1);
  });

  it('switching a row’s kind shows only that kind’s fields and saves no stray values', async () => {
    const { fixture, root, templates } = await setup();
    const rowKey = root
      .querySelector<HTMLSelectElement>('select[id^="row-kind-"]')!
      .id.replace('row-kind-', '');

    expect(root.querySelector(`#row-child-${rowKey}`)).toBeTruthy();
    choose(root.querySelector<HTMLSelectElement>(`#row-kind-${rowKey}`)!, 'Work location');
    await settle(fixture);
    expect(root.querySelector(`#row-child-${rowKey}`)).toBeNull();

    // Save stays disabled until the work-location row has a guardian.
    expect(button(root, 'Save').disabled).toBe(true);
    expect(root.textContent).toContain('Choose a guardian.');

    choose(root.querySelector<HTMLSelectElement>(`#row-guardian-${rowKey}`)!, 'Mor X');
    await settle(fixture);
    choose(root.querySelector<HTMLSelectElement>(`#row-location-${rowKey}`)!, '🚆 Randers');
    await settle(fixture);
    button(root, 'Save').click();
    await settle(fixture);

    expect(templates.replaceRows).toHaveBeenCalledWith('t-1', [
      {
        ...emptyRow(PRINT_ROW_KIND.workLocation, 'Hente'),
        guardianId: 'mum',
        workLocationId: 'randers',
      },
    ]);
  });

  it('adds, reorders and removes rows', async () => {
    const { fixture, root, templates } = await setup();

    choose(root.querySelector<HTMLSelectElement>('#new-row-kind')!, 'Blank');
    button(root, 'Add row').click();
    await settle(fixture);
    root.querySelectorAll<HTMLButtonElement>('button[aria-label="Move row up"]')[1].click();
    await settle(fixture);
    button(root, 'Save').click();
    await settle(fixture);

    expect(templates.replaceRows).toHaveBeenLastCalledWith('t-1', [
      emptyRow(PRINT_ROW_KIND.blank, ''),
      { ...emptyRow(PRINT_ROW_KIND.pickup, 'Hente'), childId: 'signe' },
    ]);

    Array.from(root.querySelectorAll('button'))
      .filter((b) => b.textContent?.trim() === 'Remove')[0]
      .click();
    await settle(fixture);
    expect(root.querySelectorAll('select[id^="row-kind-"]')).toHaveLength(1);
  });

  it('changes the layout and a guardian color', async () => {
    const { fixture, root, templates } = await setup();

    Array.from(root.querySelectorAll<HTMLButtonElement>('[role="radio"]'))
      .find((b) => b.textContent?.trim() === 'A3')!
      .click();
    choose(root.querySelector<HTMLSelectElement>('#template-weekday')!, 'Sunday');
    root
      .querySelector<HTMLButtonElement>('button[role="switch"][aria-label="Show week number"]')!
      .click();
    root
      .querySelector<HTMLElement>('app-color-swatch-picker')!
      .querySelector<HTMLButtonElement>('[role="radio"]')!
      .click();
    await settle(fixture);
    button(root, 'Save').click();
    await settle(fixture);

    expect(templates.updateLayout).toHaveBeenCalledWith('t-1', {
      paperSize: 'A3',
      defaultStartWeekday: 'Sunday',
      showWeekNumber: false,
    });
    expect(templates.replaceColors).toHaveBeenCalledWith('t-1', [
      { guardianId: 'me', color: '#f43f5e' },
    ]);
  });

  it('lists each active babysitter once and saves a babysitter color by its guardian', async () => {
    const { fixture, root, templates } = await setup();

    expect(root.textContent).toContain('Babysitter colors');
    const pickers = root.querySelectorAll<HTMLElement>(
      'app-color-swatch-picker [role="radiogroup"]',
    );
    const labels = Array.from(pickers).map((p) => p.getAttribute('aria-label'));
    expect(labels.filter((l) => l === 'Mette' || l === 'Jonas' || l === 'Gammel')).toEqual([
      'Jonas',
      'Mette',
    ]);

    root
      .querySelector<HTMLElement>('[role="radiogroup"][aria-label="Jonas"]')!
      .querySelector<HTMLButtonElement>('[role="radio"]')!
      .click();
    await settle(fixture);
    button(root, 'Save').click();
    await settle(fixture);

    expect(templates.replaceColors).not.toHaveBeenCalled();
    expect(templates.replaceBabysitterColors).toHaveBeenCalledWith('t-1', [
      { guardianId: 'mum', babysitterId: 'b-jonas', color: '#f43f5e' },
    ]);
  });

  it('clears a babysitter color', async () => {
    const { fixture, root, templates } = await setup({
      ...template,
      babysitterColors: [{ guardianId: 'me', babysitterId: 'b-mette', color: '#a855f7' }],
    });

    button(root, 'No color').click();
    await settle(fixture);
    button(root, 'Save').click();
    await settle(fixture);

    expect(templates.replaceBabysitterColors).toHaveBeenCalledWith('t-1', []);
  });

  it('lists the guardian themself first among work-location guardians', async () => {
    const { root } = await setup({
      ...template,
      rows: [{ ...emptyRow(PRINT_ROW_KIND.workLocation, 'Mig'), guardianId: 'me' }],
    });
    const guardianSelect = root.querySelector<HTMLSelectElement>('select[id^="row-guardian-"]')!;
    expect(Array.from(guardianSelect.options).map((o) => o.textContent?.trim())).toEqual([
      'Choose…',
      'Ida X',
      'Mor X',
    ]);
    expect(root.textContent).not.toContain('Refers to something you can’t see.');
  });

  it('fills the draft from the example without saving', async () => {
    const { fixture, root, templates } = await setup();

    button(root, 'Start from example').click();
    await settle(fixture);

    const labels = Array.from(
      root.querySelectorAll<HTMLInputElement>('input[id^="row-label-"]'),
    ).map((i) => i.value);
    expect(labels).toContain('Dinner');
    expect(labels).toContain('Mor at Randers');
    expect(templates.replaceRows).not.toHaveBeenCalled();
  });

  it('flags a row that refers to something the guardian can’t see', async () => {
    const { root } = await setup({
      ...template,
      rows: [
        { ...emptyRow(PRINT_ROW_KIND.calendarEvents, 'Privat'), calendarIds: ['someone-elses'] },
      ],
    });

    expect(root.textContent).toContain('Refers to something you can’t see.');
  });

  it('lets a calendar the guardian can’t see be unticked without losing the row', async () => {
    const { fixture, root, templates } = await setup({
      ...template,
      rows: [
        {
          ...emptyRow(PRINT_ROW_KIND.calendarEvents, 'Aftaler'),
          calendarIds: ['family', 'someone-elses'],
        },
      ],
    });

    root
      .querySelector<HTMLButtonElement>(
        'button[role="switch"][aria-label="A calendar you can’t see"]',
      )!
      .click();
    await settle(fixture);
    expect(root.textContent).not.toContain('Refers to something you can’t see.');
    button(root, 'Save').click();
    await settle(fixture);

    expect(templates.replaceRows).toHaveBeenCalledWith('t-1', [
      expect.objectContaining({ label: 'Aftaler', calendarIds: ['family'] }),
    ]);
  });

  // CalendarsService.listMyCalendars sorts by name; the editor keeps that order.
  it('lists the calendars to load from in the order the service returns them', async () => {
    const { root } = await setup({
      ...template,
      rows: [emptyRow(PRINT_ROW_KIND.calendarEvents, 'Aftaler')],
    });

    const calendarNames = new Set(['Skole', 'Familie', 'Arbejde']);
    const labels = Array.from(root.querySelectorAll('button[role="switch"]'))
      .map((b) => b.getAttribute('aria-label'))
      .filter((label) => calendarNames.has(label ?? ''));
    expect(labels).toEqual(['Skole', 'Familie', 'Arbejde']);
  });

  it('flags a work-location row whose location was archived', async () => {
    const { root } = await setup({
      ...template,
      rows: [
        {
          ...emptyRow(PRINT_ROW_KIND.workLocation, 'Mor'),
          guardianId: 'mum',
          workLocationId: 'gone',
        },
      ],
    });

    expect(root.textContent).toContain('Refers to something you can’t see.');
  });

  it('deletes after confirmation and returns to printing', async () => {
    const { fixture, root, templates, navigate } = await setup();

    button(root, 'Delete template').click();
    await settle(fixture);
    expect(templates.delete).not.toHaveBeenCalled();
    button(root, 'Delete').click();
    await settle(fixture);

    expect(templates.delete).toHaveBeenCalledWith('t-1');
    expect(navigate).toHaveBeenCalledWith(['/guardian/print']);
  });

  it('shows the save error and keeps the draft', async () => {
    const { fixture, root, templates } = await setup();
    templates.rename.mockRejectedValue(new Error('400'));

    const name = root.querySelector<HTMLInputElement>('#template-name')!;
    name.value = 'Skoleuge';
    name.dispatchEvent(new Event('input'));
    await settle(fixture);
    button(root, 'Save').click();
    await settle(fixture);

    expect(root.textContent).toContain('Unable to save the template.');
    expect(root.querySelector<HTMLInputElement>('#template-name')!.value).toBe('Skoleuge');
  });

  it('offers no rows from features that are turned off, and does not look their data up', async () => {
    disableFeatures('mealplans', 'pickups', 'workLocations', 'nightDuty', 'babysitters');
    const { fixture, root } = await setup();

    const kinds = Array.from(root.querySelectorAll<HTMLOptionElement>('#new-row-kind option')).map(
      (option) => option.textContent?.trim(),
    );
    expect(kinds).toEqual([
      'Mark days',
      'Events',
      'Chores checklist',
      'Tasks and appointments',
      'Blank',
    ]);

    button(root, 'Start from example').click();
    await settle(fixture);
    const labels = Array.from(
      root.querySelectorAll<HTMLInputElement>('input[id^="row-label-"]'),
    ).map((i) => i.value);
    expect(labels).not.toContain('Dinner');
    expect(labels).not.toContain('Mor at Randers');

    const babysitters = TestBed.inject(BabysittersService);
    expect(babysitters.listMine).not.toHaveBeenCalled();
    expect(babysitters.listForChild).not.toHaveBeenCalled();
    expect(TestBed.inject(WorkLocationsService).getSchedule).not.toHaveBeenCalled();
  });

  it('keeps the kind of an existing row from a turned-off feature in its own select', async () => {
    disableFeatures('pickups');
    const { root } = await setup();

    const rowKind = root.querySelector<HTMLSelectElement>('select[id^="row-kind-"]')!;
    expect(rowKind.selectedOptions[0]?.textContent?.trim()).toBe('Drop-off / pick-up');

    const newRowKinds = Array.from(
      root.querySelectorAll<HTMLOptionElement>('#new-row-kind option'),
    ).map((option) => option.textContent?.trim());
    expect(newRowKinds).not.toContain('Drop-off / pick-up');
  });

  describe('labels and options', () => {
    it('offers every kind of row, in order, in the new-row select', async () => {
      const { root } = await setup();

      expect(optionTexts(root.querySelector('#new-row-kind'))).toEqual([
        'Meal',
        'Drop-off / pick-up',
        'Work location',
        'Night duty',
        'Mark days',
        'Events',
        'Chores checklist',
        'Tasks and appointments',
        'Blank',
      ]);
    });

    it('offers the meal slots of a meal row', async () => {
      const { fixture, root } = await setup();

      chooseIn(root, '#new-row-kind', 'Meal');
      button(root, 'Add row').click();
      await settle(fixture);

      expect(optionTexts(root.querySelector('select[id^="row-meal-slot-"]'))).toEqual([
        'Choose…',
        'Breakfast',
        'Lunch',
        'Dinner',
        'Snack',
      ]);
    });

    it('offers 1 to 8 items, or no limit, on an events row', async () => {
      const { root } = await setup({
        ...template,
        rows: [emptyRow(PRINT_ROW_KIND.calendarEvents, 'Aftaler')],
      });

      expect(optionTexts(root.querySelector('select[id^="row-max-"]'))).toEqual([
        'No limit',
        '1',
        '2',
        '3',
        '4',
        '5',
        '6',
        '7',
        '8',
      ]);
    });

    it('keeps a row’s own kind in its select while other turned-off kinds stay out', async () => {
      disableFeatures('pickups', 'nightDuty');
      const { root } = await setup();

      expect(optionTexts(root.querySelector('select[id^="row-kind-"]'))).toEqual([
        'Meal',
        'Drop-off / pick-up',
        'Work location',
        'Mark days',
        'Events',
        'Chores checklist',
        'Tasks and appointments',
        'Blank',
      ]);
    });

    it('labels the paper sizes', async () => {
      const { root } = await setup();

      const papers = Array.from(root.querySelectorAll('[role="radio"]'))
        .map((b) => b.textContent?.trim())
        .filter((text) => text === 'A4' || text === 'A3');
      expect(papers).toEqual(['A4', 'A3']);
    });

    it('lists the weekdays from Monday', async () => {
      const { root } = await setup();

      expect(optionTexts(root.querySelector('#template-weekday'))).toEqual([
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ]);
    });
  });

  describe('validation', () => {
    it('asks for a name and disables Save when it is blank', async () => {
      const { fixture, root } = await setup();
      expect(footerProblem(root)).toBeNull();
      expect(button(root, 'Save').disabled).toBe(false);

      setText(root, '#template-name', '');
      await settle(fixture);

      expect(footerProblem(root)).toBe('Give the template a name.');
      expect(button(root, 'Save').disabled).toBe(true);
    });

    it('treats a name of only spaces as blank', async () => {
      const { fixture, root } = await setup();

      setText(root, '#template-name', '   ');
      await settle(fixture);

      expect(footerProblem(root)).toBe('Give the template a name.');
      expect(button(root, 'Save').disabled).toBe(true);
    });

    it('asks for at least one row', async () => {
      const { fixture, root } = await setup();

      button(root, 'Remove').click();
      await settle(fixture);

      expect(footerProblem(root)).toBe('Add at least one row.');
      expect(button(root, 'Save').disabled).toBe(true);
    });

    it('reports the problem of a later row when the first row is fine', async () => {
      const { root } = await setup({
        ...template,
        rows: [
          { ...emptyRow(PRINT_ROW_KIND.pickup, 'Hente'), childId: 'signe' },
          emptyRow(PRINT_ROW_KIND.pickup, 'Bringe'),
        ],
      });

      expect(footerProblem(root)).toBe('Choose a child.');
      expect(button(root, 'Save').disabled).toBe(true);
    });
  });

  describe('guardian colors', () => {
    const colored = { ...template, guardianColors: [{ guardianId: 'me', color: '#f43f5e' }] };

    it('shows the saved color as chosen, and only for that guardian', async () => {
      const { root } = await setup(colored);

      const checked = (name: string) =>
        Array.from(
          root.querySelectorAll(
            `[role="radiogroup"][aria-label="${name}"] [role="radio"][aria-checked="true"]`,
          ),
        ).map((b) => b.getAttribute('aria-label'));
      expect(checked('Ida X')).toEqual(['#f43f5e']);
      expect(checked('Mor X')).toEqual([]);
      expect(button(root, 'No color')).toBeTruthy();
    });

    it('removes the color when it is cleared', async () => {
      const { fixture, root, templates } = await setup(colored);

      button(root, 'No color').click();
      await settle(fixture);
      expect(root.textContent).not.toContain('No color');
      await settleSave(fixture, root);

      expect(templates.replaceColors).toHaveBeenCalledWith('t-1', []);
    });
  });

  describe('meal scope', () => {
    const groups = [{ id: 'g1', name: 'Family' }];
    const meal = (changes: Partial<PrintTemplate['rows'][number]>) => ({
      ...emptyRow(PRINT_ROW_KIND.meal, 'Mad'),
      mealSlot: 'Dinner' as const,
      ...changes,
    });
    const scopeSelect = (root: HTMLElement) =>
      Array.from(root.querySelectorAll<HTMLSelectElement>('select[id^="row-meal-scope-"]'));

    it('shows the scope each row has', async () => {
      const { root } = await setup(
        {
          ...template,
          rows: [meal({ childId: 'signe' }), meal({ mealGroupId: 'g1' }), meal({})],
        },
        { groups },
      );

      const selects = scopeSelect(root);
      expect(selects.map((s) => [s.value, s.selectedOptions[0]?.textContent?.trim()])).toEqual([
        ['child:signe', 'Signe'],
        ['group:g1', 'Family'],
        ['', 'Choose…'],
      ]);
    });

    it('saves a child, a group, or nothing as the scope', async () => {
      const { fixture, root, templates } = await setup(
        { ...template, rows: [meal({})] },
        { groups },
      );
      expect(footerProblem(root)).toBe('Choose a meal plan.');

      chooseIn(root, 'select[id^="row-meal-scope-"]', 'Signe');
      await settle(fixture);
      await settleSave(fixture, root);
      expect(rowsOf(templates)[0]).toMatchObject({ childId: 'signe', mealGroupId: null });

      chooseIn(root, 'select[id^="row-meal-scope-"]', 'Family');
      await settle(fixture);
      expect(staleFlags(root)).toEqual([false]);
      await settleSave(fixture, root);
      expect(rowsOf(templates)[0]).toMatchObject({ childId: null, mealGroupId: 'g1' });

      chooseIn(root, 'select[id^="row-meal-scope-"]', 'Choose…');
      await settle(fixture);
      expect(footerProblem(root)).toBe('Choose a meal plan.');
      expect(button(root, 'Save').disabled).toBe(true);
    });
  });

  describe('fillExample and babysitters', () => {
    it('fills the draft with the example rows and their labels', async () => {
      const { fixture, root } = await setup();

      button(root, 'Start from example').click();
      await settle(fixture);

      expect(rowLabels(root)).toEqual([
        'Dinner',
        'Signe: drop-off / pick-up',
        'Mor at Randers',
        'Signe’s activities',
        'Signe’s chores',
        'Appointments / other',
        'Notes',
      ]);
    });

    it('lists an active babysitter of the guardian even when the child list lacks them', async () => {
      const { root } = await setup(template, {
        childBabysitters: [{ guardianId: 'mum', id: 'b-jonas', name: 'Jonas', contactInfo: '' }],
      });

      const labels = Array.from(
        root.querySelectorAll('app-color-swatch-picker [role="radiogroup"]'),
      ).map((p) => p.getAttribute('aria-label'));
      expect(labels.filter((l) => ['Mette', 'Jonas', 'Gammel'].includes(l ?? ''))).toEqual([
        'Jonas',
        'Mette',
      ]);
    });
  });

  describe('save change detection', () => {
    const chooseA3 = (root: HTMLElement) =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('[role="radio"]'))
        .find((b) => b.textContent?.trim() === 'A3')!
        .click();

    it('sends the name trimmed', async () => {
      const { fixture, root, templates } = await setup();

      setText(root, '#template-name', '  Ny  ');
      await settle(fixture);
      await settleSave(fixture, root);

      expect(templates.rename).toHaveBeenCalledWith('t-1', 'Ny');
    });

    it('does not rename when only the padding around the name changed', async () => {
      const { fixture, root, templates } = await setup();

      setText(root, '#template-name', ' Ugeplan ');
      chooseA3(root);
      await settle(fixture);
      await settleSave(fixture, root);

      expect(templates.rename).not.toHaveBeenCalled();
      expect(templates.updateLayout).toHaveBeenCalledTimes(1);
    });

    const layoutCases: [string, (root: HTMLElement) => void, object][] = [
      [
        'paper size',
        chooseA3,
        { paperSize: 'A3', defaultStartWeekday: 'Monday', showWeekNumber: true },
      ],
      [
        'start weekday',
        (root) => chooseIn(root, '#template-weekday', 'Sunday'),
        { paperSize: 'A4', defaultStartWeekday: 'Sunday', showWeekNumber: true },
      ],
      [
        'week number',
        (root) => calendarSwitchByLabel(root, 'Show week number').click(),
        { paperSize: 'A4', defaultStartWeekday: 'Monday', showWeekNumber: false },
      ],
    ];

    function calendarSwitchByLabel(root: HTMLElement, label: string): HTMLButtonElement {
      return calendarSwitch(root, label);
    }

    for (const [name, change, layout] of layoutCases) {
      it(`sends only the layout when only the ${name} changed`, async () => {
        const { fixture, root, templates } = await setup();

        change(root);
        await settle(fixture);
        await settleSave(fixture, root);

        expect(templates.updateLayout).toHaveBeenCalledTimes(1);
        expect(templates.updateLayout).toHaveBeenCalledWith('t-1', layout);
        expect(templates.rename).not.toHaveBeenCalled();
        expect(templates.replaceRows).not.toHaveBeenCalled();
        expect(templates.replaceColors).not.toHaveBeenCalled();
      });
    }

    it('shows an error and stays on the page when the delete fails', async () => {
      const { fixture, root, templates, navigate } = await setup();
      templates.delete.mockRejectedValue(new Error('500'));

      button(root, 'Delete template').click();
      await settle(fixture);
      button(root, 'Delete').click();
      await settle(fixture);

      expect(root.textContent).toContain('Unable to delete the template.');
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('stale rows', () => {
    const healthyPickup = { ...emptyRow(PRINT_ROW_KIND.pickup, 'Hente'), childId: 'signe' };
    const groups = [{ id: 'g1', name: 'Family' }];

    it('flags a row for an unknown child and no other row', async () => {
      const { root } = await setup({
        ...template,
        rows: [healthyPickup, { ...emptyRow(PRINT_ROW_KIND.pickup, 'Spøgelse'), childId: 'ghost' }],
      });

      expect(staleFlags(root)).toEqual([false, true]);
    });

    it('flags a row for an unknown meal group and no other row', async () => {
      const meal = { ...emptyRow(PRINT_ROW_KIND.meal, 'Mad'), mealSlot: 'Dinner' as const };
      const { root } = await setup(
        {
          ...template,
          rows: [
            { ...meal, mealGroupId: 'g1' },
            { ...meal, mealGroupId: 'ghost' },
          ],
        },
        { groups },
      );

      expect(staleFlags(root)).toEqual([false, true]);
    });

    it('flags a row for an unknown guardian and no other row', async () => {
      const { root } = await setup({
        ...template,
        rows: [
          { ...emptyRow(PRINT_ROW_KIND.workLocation, 'Mor'), guardianId: 'mum' },
          { ...emptyRow(PRINT_ROW_KIND.workLocation, 'Ukendt'), guardianId: 'ghost' },
        ],
      });

      expect(staleFlags(root)).toEqual([false, true]);
    });

    it('flags a work-location row whose location is archived', async () => {
      const { root } = await setup(
        {
          ...template,
          rows: [
            {
              ...emptyRow(PRINT_ROW_KIND.workLocation, 'Aktiv'),
              guardianId: 'mum',
              workLocationId: 'randers',
            },
            {
              ...emptyRow(PRINT_ROW_KIND.workLocation, 'Gammel'),
              guardianId: 'mum',
              workLocationId: 'old',
            },
          ],
        },
        {
          locations: {
            mum: [randers, { ...randers, id: 'old', name: 'Old', isArchived: true }],
          },
        },
      );

      expect(staleFlags(root)).toEqual([false, true]);
    });

    it('flags nothing when every row refers to something the guardian can see', async () => {
      const { root } = await setup(
        {
          ...template,
          rows: [
            healthyPickup,
            { ...emptyRow(PRINT_ROW_KIND.meal, 'Mad'), mealGroupId: 'g1', mealSlot: 'Dinner' },
            {
              ...emptyRow(PRINT_ROW_KIND.workLocation, 'Mor'),
              guardianId: 'mum',
              workLocationId: 'randers',
            },
            {
              ...emptyRow(PRINT_ROW_KIND.calendarEvents, 'Aftaler'),
              calendarIds: ['school', 'family'],
            },
          ],
        },
        { groups },
      );

      expect(staleFlags(root)).toEqual([false, false, false, false]);
      expect(root.textContent).not.toContain('Refers to something you can’t see.');
    });
  });

  describe('calendar rows', () => {
    const events = (calendarIds: string[] | null) => ({
      ...template,
      rows: [{ ...emptyRow(PRINT_ROW_KIND.calendarEvents, 'Aftaler'), calendarIds }],
    });
    const unknown = (count: number) => Array.from({ length: count }, (_, i) => `x${i + 1}`);

    it('treats a row without calendars as having none to untick', async () => {
      const { fixture, root, templates } = await setup(events(null));

      expect(calendarSwitch(root, 'A calendar you can’t see')).toBeNull();
      expect(staleFlags(root)).toEqual([false]);

      calendarSwitch(root, 'Skole').click();
      await settle(fixture);
      await settleSave(fixture, root);

      expect(rowsOf(templates)[0].calendarIds).toEqual(['school']);
    });

    it('appends a ticked calendar and removes an unticked one', async () => {
      const { fixture, root, templates } = await setup(events(['family']));

      calendarSwitch(root, 'Skole').click();
      await settle(fixture);
      await settleSave(fixture, root);
      expect(rowsOf(templates)[0].calendarIds).toEqual(['family', 'school']);

      calendarSwitch(root, 'Familie').click();
      await settle(fixture);
      await settleSave(fixture, root);
      expect(rowsOf(templates)[0].calendarIds).toEqual(['school']);
    });

    it('puts a calendar that is ticked again at the end', async () => {
      const { fixture, root, templates } = await setup(events(['school', 'family']));

      calendarSwitch(root, 'Skole').click();
      await settle(fixture);
      calendarSwitch(root, 'Skole').click();
      await settle(fixture);
      await settleSave(fixture, root);

      expect(rowsOf(templates)[0].calendarIds).toEqual(['family', 'school']);
    });

    it('stops offering more calendars at ten, but keeps the ticked ones switchable', async () => {
      const { root } = await setup(events(['school', 'family', ...unknown(8)]));

      expect(calendarSwitch(root, 'Arbejde').disabled).toBe(true);
      expect(calendarSwitch(root, 'Skole').disabled).toBe(false);
      expect(calendarSwitch(root, 'Familie').disabled).toBe(false);
    });

    it('still offers another calendar at nine', async () => {
      const { root } = await setup(events(['school', 'family', ...unknown(7)]));

      expect(calendarSwitch(root, 'Arbejde').disabled).toBe(false);
    });

    it('lists the active locations of the guardian and the row’s own archived one', async () => {
      const { root } = await setup(
        {
          ...template,
          rows: [
            {
              ...emptyRow(PRINT_ROW_KIND.workLocation, 'Mor'),
              guardianId: 'mum',
              workLocationId: 'old1',
            },
          ],
        },
        {
          locations: {
            mum: [
              randers,
              { ...randers, id: 'old1', name: 'Old one', icon: '🏠', isArchived: true },
              { ...randers, id: 'old2', name: 'Old two', icon: '🏠', isArchived: true },
            ],
          },
        },
      );

      expect(optionTexts(root.querySelector('select[id^="row-location-"]'))).toEqual([
        'Show the location name',
        '🚆 Randers',
        '🏠 Old one',
      ]);
    });

    it('trims a guardian name without a family name', async () => {
      const { root } = await setup(
        {
          ...template,
          rows: [{ ...emptyRow(PRINT_ROW_KIND.workLocation, 'Mor'), guardianId: 'mum' }],
        },
        { childGuardians: [{ id: 'mum', name: { givenName: 'Mor', familyName: '' } }] },
      );

      // textContent, not optionTexts: optionTexts trims, which would hide the trailing space.
      const options = Array.from(
        root.querySelectorAll<HTMLOptionElement>('select[id^="row-guardian-"] option'),
      ).map((o) => o.textContent);
      expect(options).toContain('Mor');
      expect(options).not.toContain('Mor ');
    });
  });

  describe('editing rows by key', () => {
    const three = {
      ...template,
      rows: ['A', 'B', 'C'].map((label) => emptyRow(PRINT_ROW_KIND.blank, label)),
    };
    // The buttons at the bounds are disabled, so the DOM can't reach move()'s guard.
    const mover = (fixture: { componentInstance: unknown }) =>
      fixture.componentInstance as unknown as { move(index: number, offset: number): void };
    const kindTexts = (root: HTMLElement) =>
      Array.from(root.querySelectorAll<HTMLSelectElement>('select[id^="row-kind-"]')).map((s) =>
        s.selectedOptions[0]?.textContent?.trim(),
      );

    it('edits only the row whose label changed', async () => {
      const { fixture, root, templates } = await setup(three);

      setText(root, 'input[id^="row-label-"]', 'B2', 1);
      await settle(fixture);
      expect(rowLabels(root)).toEqual(['A', 'B2', 'C']);
      await settleSave(fixture, root);

      expect(rowsOf(templates).map((r) => r.label)).toEqual(['A', 'B2', 'C']);
    });

    it('changes the kind of only the row it was changed on, and keeps its label', async () => {
      const { fixture, root } = await setup(three);

      choose(root.querySelectorAll<HTMLSelectElement>('select[id^="row-kind-"]')[1], 'Mark days');
      await settle(fixture);

      expect(kindTexts(root)).toEqual(['Blank', 'Mark days', 'Blank']);
      expect(rowLabels(root)).toEqual(['A', 'B', 'C']);
    });

    it('removes only the row that was removed', async () => {
      const { fixture, root } = await setup(three);

      Array.from(root.querySelectorAll('button'))
        .filter((b) => b.textContent?.trim() === 'Remove')[1]
        .click();
      await settle(fixture);

      expect(rowLabels(root)).toEqual(['A', 'C']);
    });

    it('moves a row up with the up button', async () => {
      const { fixture, root } = await setup(three);

      root.querySelectorAll<HTMLButtonElement>('button[aria-label="Move row up"]')[1].click();
      await settle(fixture);

      expect(rowLabels(root)).toEqual(['B', 'A', 'C']);
    });

    it('ignores a move past either end', async () => {
      const { fixture, root } = await setup(three);

      expect(() => mover(fixture).move(0, -1)).not.toThrow();
      expect(() => mover(fixture).move(2, 1)).not.toThrow();
      await settle(fixture);

      expect(rowLabels(root)).toEqual(['A', 'B', 'C']);
    });

    it('moves a row to the first and to the last place', async () => {
      const { fixture, root } = await setup(three);

      mover(fixture).move(1, -1);
      await settle(fixture);
      expect(rowLabels(root)).toEqual(['B', 'A', 'C']);

      mover(fixture).move(1, 1);
      await settle(fixture);
      expect(rowLabels(root)).toEqual(['B', 'C', 'A']);
    });

    it('moves the first row down and the last row up', async () => {
      const { fixture, root } = await setup(three);

      mover(fixture).move(0, 1);
      await settle(fixture);
      expect(rowLabels(root)).toEqual(['B', 'A', 'C']);

      mover(fixture).move(2, -1);
      await settle(fixture);
      expect(rowLabels(root)).toEqual(['B', 'C', 'A']);
    });
  });

  describe('preview loading', () => {
    const PICKUP = (overrides: Partial<PickupOccurrence>) =>
      ({
        assignee: { kind: 0, guardianId: 'g1' },
        date: '2026-10-05',
        slot: 'DropOff',
        ...overrides,
      }) as PickupOccurrence;
    const planned = (date: string, responsible: object): Night =>
      ({
        date,
        status: { kind: 2, entry: { responsible }, source: 'Pattern', scheduled: null },
      }) as Night;
    const occurrence = (overrides: Partial<FlatOccurrence<CalendarItemOccurrence>>) =>
      nestOccurrence<CalendarItemOccurrence>({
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
    const sheetText = (root: HTMLElement) =>
      root.querySelector('app-week-plan-sheet')!.textContent ?? '';
    const reload = async (fixture: { detectChanges: () => void }) => {
      await vi.advanceTimersByTimeAsync(500);
      await settle(fixture);
    };
    const pickupFor = (name: string): WeekPlanSources => ({
      ...emptySources(),
      pickups: new Map([['signe', [PICKUP({})]]]),
      names: new Map([['g1', name]]),
    });
    const rowsForRefetch = [
      { ...emptyRow(PRINT_ROW_KIND.pickup, 'Hente'), childId: 'signe' },
      { ...emptyRow(PRINT_ROW_KIND.workLocation, 'Mor'), guardianId: 'mum' },
      { ...emptyRow(PRINT_ROW_KIND.calendarEvents, 'Aftaler'), calendarIds: ['family'] },
      { ...emptyRow(PRINT_ROW_KIND.meal, 'Mad'), mealGroupId: 'g1', mealSlot: 'Dinner' as const },
    ];

    beforeEach(() => useWeek('2026-10-05'));

    it('prints the week, the pickup words and the night words in the preview', async () => {
      const { fixture, root } = await setup(
        {
          ...template,
          rows: [
            { ...emptyRow(PRINT_ROW_KIND.pickup, 'Hente'), childId: 'signe' },
            { ...emptyRow(PRINT_ROW_KIND.nightDuty, 'Nat'), childId: 'signe' },
          ],
        },
        {
          loadSources: async () => ({
            ...emptySources(),
            pickups: new Map([
              [
                'signe',
                [
                  PICKUP({ assignee: { kind: 1 } as PickupOccurrence['assignee'] }),
                  PICKUP({
                    slot: 'PickUp',
                    assignee: { kind: 3, hostName: 'Emil' } as PickupOccurrence['assignee'],
                  }),
                  PICKUP({
                    date: '2026-10-06',
                    assignee: {
                      kind: 4,
                      guardianId: 'me',
                      babysitterId: 'b1',
                    } as PickupOccurrence['assignee'],
                  }),
                ],
              ],
            ]),
            nights: new Map([
              [
                'signe',
                [
                  planned('2026-10-05', { kind: 2, hostName: 'Oma', location: '' }),
                  planned('2026-10-06', { kind: 1, guardianId: 'me', babysitterId: 'b1' }),
                ],
              ],
            ]),
          }),
        },
      );
      await reload(fixture);

      const text = sheetText(root);
      expect(text).toContain('Alone');
      expect(text).toContain('Playdate: Emil');
      expect(text).toContain('Overnight: Oma');
      expect(text.match(/Babysitter/g)).toHaveLength(2);
      expect(
        root.querySelector('app-week-plan-sheet [role="table"]')!.getAttribute('aria-label'),
      ).toBe('Week 41');
    });

    it('prints a routine without its subtasks', async () => {
      const { fixture, root } = await setup(
        {
          ...template,
          rows: [{ ...emptyRow(PRINT_ROW_KIND.taskChecklist, 'Pligter'), calendarIds: ['school'] }],
        },
        {
          loadSources: async () => ({
            ...emptySources(),
            occurrences: new Map([
              [
                'school',
                [
                  occurrence({
                    itemId: 'r1',
                    kind: 'Task',
                    title: 'Brush teeth',
                    parentTitle: 'Morning',
                    subtaskId: 's1',
                    startsAt: '2026-10-05T06:00:00Z',
                  }),
                ],
              ],
            ]),
          }),
        },
      );
      await reload(fixture);

      expect(sheetText(root)).toContain('Morning');
      expect(sheetText(root)).not.toContain('Brush teeth');
    });

    describe('when it reloads', () => {
      async function setupRefetch() {
        const result = await setup(
          { ...template, rows: rowsForRefetch },
          { groups: [{ id: 'g1', name: 'Family' }] },
        );
        await reload(result.fixture);
        result.loader.load.mockClear();
        return result;
      }

      it('does not reload when only the name changed', async () => {
        const { fixture, root, loader } = await setupRefetch();

        setText(root, '#template-name', 'Skoleuge');
        await reload(fixture);

        expect(loader.load).not.toHaveBeenCalled();
      });

      it('reloads when a row’s child changes', async () => {
        const { fixture, root, loader } = await setupRefetch();

        chooseIn(root, 'select[id^="row-child-"]', 'Choose…');
        await reload(fixture);

        expect(loader.load).toHaveBeenCalledTimes(1);
      });

      it('reloads when a row’s guardian changes', async () => {
        const { fixture, root, loader } = await setupRefetch();

        chooseIn(root, 'select[id^="row-guardian-"]', 'Ida X');
        await reload(fixture);

        expect(loader.load).toHaveBeenCalledTimes(1);
      });

      it('reloads when a calendar is ticked', async () => {
        const { fixture, root, loader } = await setupRefetch();

        calendarSwitch(root, 'Skole').click();
        await reload(fixture);

        expect(loader.load).toHaveBeenCalledTimes(1);
      });

      it('reloads when a meal row changes from a group to a child', async () => {
        const { fixture, root, loader } = await setupRefetch();

        chooseIn(root, 'select[id^="row-meal-scope-"]', 'Signe');
        await reload(fixture);

        expect(loader.load).toHaveBeenCalledTimes(1);
      });
    });

    it('does not reload once the editor is destroyed', async () => {
      const { fixture, root, loader } = await setup();
      await reload(fixture);
      loader.load.mockClear();

      chooseIn(root, 'select[id^="row-child-"]', 'Choose…');
      await settle(fixture);
      fixture.destroy();
      await vi.advanceTimersByTimeAsync(1000);

      expect(loader.load).not.toHaveBeenCalled();
    });

    it('clears the pending preview timer when the editor is destroyed', async () => {
      const { fixture, root } = await setup();
      await reload(fixture);
      chooseIn(root, 'select[id^="row-child-"]', 'Choose…');
      await settle(fixture);
      const clear = vi.spyOn(globalThis, 'clearTimeout');

      fixture.destroy();

      expect(clear).toHaveBeenCalledTimes(1);
      clear.mockRestore();
    });

    it('shows the latest load when an earlier one finishes last', async () => {
      const pending: ((sources: WeekPlanSources) => void)[] = [];
      let calls = 0;
      const { fixture, root } = await setup(template, {
        loadSources: () => {
          calls++;
          return calls === 1
            ? Promise.resolve(emptySources())
            : new Promise((resolve) => pending.push(resolve));
        },
      });
      await reload(fixture);

      chooseIn(root, 'select[id^="row-child-"]', 'Choose…');
      await reload(fixture);
      chooseIn(root, 'select[id^="row-child-"]', 'Signe');
      await reload(fixture);
      expect(pending).toHaveLength(2);

      pending[1](pickupFor('Second'));
      await settle(fixture);
      pending[0](pickupFor('First'));
      await settle(fixture);

      expect(sheetText(root)).toContain('Second');
      expect(sheetText(root)).not.toContain('First');
    });
  });

  describe('live preview size', () => {
    const PX_PER_MM = 96 / 25.4;
    const A4 = { width: 281 * PX_PER_MM, height: 194 * PX_PER_MM };
    const A3 = { width: 404 * PX_PER_MM, height: 281 * PX_PER_MM };

    // A stand-in for the browser's ResizeObserver: records what is observed and lets the spec
    // report a new content width.
    class FakeResizeObserver {
      static instances: FakeResizeObserver[] = [];
      readonly observed: Element[] = [];
      disconnected = false;

      constructor(private readonly callback: ResizeObserverCallback) {
        FakeResizeObserver.instances.push(this);
      }

      observe(target: Element): void {
        this.observed.push(target);
      }

      unobserve(): void {
        // Not used by the editor.
      }

      disconnect(): void {
        this.disconnected = true;
      }

      resize(width: number): void {
        this.callback(
          [{ target: this.observed[0], contentRect: { width } } as unknown as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        );
      }
    }

    beforeEach(() => {
      FakeResizeObserver.instances = [];
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    });
    afterEach(() => vi.unstubAllGlobals());

    // The sized box is the sheet's grandparent; its scaled wrapper is the sheet's parent.
    function previewBox(root: HTMLElement) {
      const scaled = root.querySelector('app-week-plan-sheet')!.parentElement!;
      const box = scaled.parentElement!;
      return {
        frame: box.parentElement!,
        width: parseFloat(box.style.width),
        height: parseFloat(box.style.height),
        scale: parseFloat(scaled.style.getPropertyValue('--preview-scale')),
      };
    }

    function observer(): FakeResizeObserver {
      expect(FakeResizeObserver.instances).toHaveLength(1);
      return FakeResizeObserver.instances[0];
    }

    it('is 384px wide until the frame has been measured', async () => {
      const { root } = await setup();

      const box = previewBox(root);
      expect(box.width).toBe(384);
      expect(box.scale).toBeCloseTo(384 / A4.width, 6);
      expect(box.height).toBeCloseTo((A4.height * 384) / A4.width, 3);
    });

    it('observes the bordered frame around the preview and scrolls nothing', async () => {
      const { root } = await setup();

      const { frame } = previewBox(root);
      expect(observer().observed).toEqual([frame]);
      expect(frame.classList).toContain('overflow-hidden');
      expect(frame.classList).not.toContain('overflow-auto');
    });

    it('follows the measured width of its column', async () => {
      const { fixture, root } = await setup();

      observer().resize(640.7);
      await settle(fixture);

      const box = previewBox(root);
      expect(box.width).toBe(640);
      expect(box.scale).toBeCloseTo(640 / A4.width, 6);
      expect(box.height).toBeCloseTo((A4.height * 640) / A4.width, 3);

      observer().resize(345);
      await settle(fixture);
      expect(previewBox(root).width).toBe(345);
    });

    it('keeps the last width when the frame measures 0', async () => {
      const { fixture, root } = await setup();

      observer().resize(500);
      await settle(fixture);
      observer().resize(0);
      await settle(fixture);

      expect(previewBox(root).width).toBe(500);
    });

    it('stops growing at 900px', async () => {
      const { fixture, root } = await setup();

      observer().resize(1200);
      await settle(fixture);

      const box = previewBox(root);
      expect(box.width).toBe(900);
      expect(box.scale).toBeCloseTo(900 / A4.width, 6);
    });

    it('keeps the paper’s proportions when switching to A3', async () => {
      const { fixture, root } = await setup();
      observer().resize(640);
      await settle(fixture);

      Array.from(root.querySelectorAll<HTMLButtonElement>('[role="radio"]'))
        .find((b) => b.textContent?.trim() === 'A3')!
        .click();
      await settle(fixture);

      const box = previewBox(root);
      expect(box.width).toBe(640);
      expect(box.scale).toBeCloseTo(640 / A3.width, 6);
      expect(box.height).toBeCloseTo((A3.height * 640) / A3.width, 3);
      expect(box.height / box.width).not.toBeCloseTo(A4.height / A4.width, 2);
    });

    it('disconnects the observer when the editor is destroyed', async () => {
      const { fixture } = await setup();
      const resizes = observer();
      expect(resizes.disconnected).toBe(false);

      fixture.destroy();

      expect(resizes.disconnected).toBe(true);
    });

    it('keeps the 384px preview where ResizeObserver does not exist', async () => {
      vi.stubGlobal('ResizeObserver', undefined);

      const { root } = await setup();

      expect(previewBox(root).width).toBe(384);
      expect(FakeResizeObserver.instances).toHaveLength(0);
    });
  });
});
