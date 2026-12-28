import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { toIsoDate, todayIsoDate } from '../../../../core/date-utils';
import { ChildSummary, GuardiansService } from '../../../../core/guardians.service';
import {
  Meal,
  MealPlanEntry,
  MealplanScope,
  MealSlot,
  MealplansService,
} from '../../../../core/mealplans.service';
import { TranslationService } from '../../../../core/i18n/translation.service';
import { MealieService } from '../../../../core/mealie.service';
import { AssignMealplan } from './assign-mealplan';

describe('AssignMealplan', () => {
  const familyScope: MealplanScope = { kind: 'family', childId: 'child-1' };
  const groupManageScope: MealplanScope = {
    kind: 'group',
    groupId: 'group-1',
    groupName: 'The Fam',
    accessTier: 'Manage',
  };
  const groupViewScope: MealplanScope = {
    kind: 'group',
    groupId: 'group-1',
    groupName: 'The Fam',
    accessTier: 'View',
  };

  const otherFamilyScope: MealplanScope = { kind: 'family', childId: 'child-2' };
  const otherGroupScope: MealplanScope = {
    kind: 'group',
    groupId: 'group-2',
    groupName: 'Other',
    accessTier: 'Manage',
  };
  // Same underlying id as familyScope, different kind.
  const groupSameIdScope: MealplanScope = {
    kind: 'group',
    groupId: 'child-1',
    groupName: 'Same id',
    accessTier: 'Manage',
  };

  const today = todayIsoDate();
  const updateError = 'Unable to update the meal plan. Please try again.';

  // A promise the test settles by hand, to hold a save in flight while the view changes.
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  // Mirrors the component's own local-timezone day arithmetic (see parseIsoDate/buildDays in
  // assign-mealplan.ts) so tests can compute the exact date a "next/previous week" navigation or
  // a past-day check should land on, without depending on UTC-vs-local edge cases.
  function addDays(isoDate: string, offset: number): string {
    const [year, month, day] = isoDate.split('-').map(Number);
    return toIsoDate(new Date(year, month - 1, day + offset));
  }

  function meal(overrides: Partial<Meal> = {}): Meal {
    return {
      id: 'meal-1',
      name: 'Pancakes',
      description: '',
      icon: '🥞',
      color: '#fff',
      isArchived: false,
      ratings: [],
      createdBy: 'guardian-1',
      lastModifiedBy: 'guardian-1',
      eatingOut: 'None',
      recipe: null,
      ...overrides,
    };
  }

  const pancakes = meal();
  const tacos = meal({ id: 'meal-2', name: 'Tacos', icon: '🌮' });

  function entry(overrides: Partial<MealPlanEntry> = {}): MealPlanEntry {
    return {
      date: today,
      slot: 'Breakfast',
      mealId: 'meal-1',
      mealName: 'Pancakes',
      icon: '🥞',
      color: '#fff',
      rating: null,
      notes: '',
      assignedBy: 'guardian-1',
      allRatings: [],
      eatingOut: 'None',
      ...overrides,
    };
  }

  interface Stubs {
    scope?: MealplanScope;
    meals?: Meal[];
    mealplans?: Partial<MealplansService>;
    guardians?: Partial<GuardiansService>;
    mealieChildId?: string | null;
  }

  async function setup(stubs: Stubs = {}) {
    const mealsState = signal<Meal[]>(stubs.meals ?? [pancakes, tacos]);
    const mealplansStub: Partial<MealplansService> = {
      meals: mealsState.asReadonly(),
      listMeals: vi.fn(async () => mealsState()),
      listMealPlan: vi.fn(async () => []),
      assignMealToSlot: vi.fn(async (_scope, date, slot, mealId) => {
        const matched = mealsState().find((candidate) => candidate.id === mealId);
        return entry({
          date,
          slot,
          mealId,
          mealName: matched?.name ?? mealId,
          icon: matched?.icon ?? '🍽️',
        });
      }),
      clearMealSlot: vi.fn(async () => undefined),
      ...stubs.mealplans,
    };
    const guardiansStub: Partial<GuardiansService> = {
      listMyChildren: vi.fn(async () => []),
      ...stubs.guardians,
    };

    await TestBed.configureTestingModule({
      imports: [AssignMealplan],
      providers: [
        { provide: MealplansService, useValue: mealplansStub },
        { provide: GuardiansService, useValue: guardiansStub },
        { provide: MealieService, useValue: { listShoppingLists: vi.fn(async () => []) } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(AssignMealplan);
    fixture.componentRef.setInput('scope', stubs.scope ?? familyScope);
    fixture.componentRef.setInput('mealieChildId', stubs.mealieChildId ?? null);

    return { fixture, mealplans: mealplansStub, guardians: guardiansStub };
  }

  // The app runs zoneless with these services stubbed directly (not HttpClient), so no
  // PendingTasks entry is registered for the mocked promise chains and fixture.whenStable()
  // resolves immediately without waiting for them -- see docs/testing.md. A macrotask flush
  // reliably drains any depth of chained awaits (including a Promise.all of two mocked calls).
  async function settle(fixture: ComponentFixture<unknown>) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  // Every grid cell's cdkDropList div carries `id="${date}|${slot}"` (see assign-mealplan.html),
  // which uniquely locates one of the 7x4 app-meal-picker instances without depending on DOM order.
  // Scoped to the table: jsdom has no Tailwind, so the day list (shown below xl) renders too.
  function cell(compiled: HTMLElement, date: string, slot: MealSlot): HTMLElement {
    return compiled.querySelector(`table [id="${date}|${slot}"]`) as HTMLElement;
  }

  // The day list below xl: one <li> per day, each with a <dl> of slot label (<dt>) and picker (<dd>).
  function listDays(compiled: HTMLElement): HTMLElement[] {
    return Array.from(compiled.querySelectorAll<HTMLElement>('ol > li'));
  }

  function listSlot(compiled: HTMLElement, dayIndex: number, label: string): HTMLElement {
    const row = Array.from(listDays(compiled)[dayIndex].querySelectorAll('dl > div')).find(
      (candidate) => candidate.querySelector('dt')?.textContent?.trim() === label,
    );
    return row!.querySelector('dd') as HTMLElement;
  }

  function pickerInput(compiled: HTMLElement, date: string, slot: MealSlot): HTMLInputElement {
    return cell(compiled, date, slot).querySelector('input')!;
  }

  // Unlike a direct MealPicker unit test (already mid-CD-cycle from its own setup), a raw
  // dispatchEvent inside this host component's test isn't guaranteed to be followed by a render
  // pass before the next synchronous line runs, so an explicit detectChanges() makes the opened
  // dropdown's <ul> actually show up in the DOM before it's queried.
  function openPicker(fixture: ComponentFixture<unknown>, date: string, slot: MealSlot): void {
    pickerInput(fixture.nativeElement as HTMLElement, date, slot).dispatchEvent(new Event('focus'));
    fixture.detectChanges();
  }

  function mealOption(
    compiled: HTMLElement,
    date: string,
    slot: MealSlot,
    label: string,
  ): HTMLButtonElement {
    return Array.from(
      cell(compiled, date, slot).querySelectorAll<HTMLButtonElement>('ul li button'),
    ).find((button) => button.textContent?.includes(label))!;
  }

  function findButtonByText(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
    return Array.from(compiled.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === text,
    );
  }

  interface SlotRef {
    date: string;
    slot: MealSlot;
  }

  // onMealDrop is a `protected` handler wired to (cdkDropListDropped) and reads only
  // event.item.data/event.container.data, so a minimal object covering those two fields (rather
  // than a real pointer-driven CDK drag sequence, impractical to simulate in jsdom) is enough to
  // exercise it directly.
  interface AssignMealplanInternals {
    onMealDrop(event: CdkDragDrop<SlotRef>): Promise<void>;
    onSlotChange(date: string, slot: MealSlot, mealId: string): Promise<void>;
  }

  function internals(fixture: ComponentFixture<AssignMealplan>): AssignMealplanInternals {
    return fixture.componentInstance as unknown as AssignMealplanInternals;
  }

  function dragEvent(source: SlotRef, target: SlotRef): CdkDragDrop<SlotRef> {
    return {
      item: { data: source },
      container: { data: target },
    } as unknown as CdkDragDrop<SlotRef>;
  }

  it('shows the loading message before the plan and meal library resolve', async () => {
    const { fixture } = await setup();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Loading the meal plan…');
  });

  it('marks a slot holding an eating-out meal, in both the table and the day list', async () => {
    const restaurant = meal({ id: 'meal-out', name: 'Restaurant', eatingOut: 'Restaurant' });
    const { fixture } = await setup({
      meals: [pancakes, restaurant],
      mealplans: {
        listMealPlan: vi.fn(async () => [
          entry({ slot: 'Breakfast' }),
          entry({
            slot: 'Dinner',
            mealId: 'meal-out',
            mealName: 'Restaurant',
            eatingOut: 'Restaurant',
          }),
        ]),
      },
    });
    await settle(fixture);

    const marked = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'app-meal-picker input.border-dashed',
    );
    expect(marked.length).toBe(2);
    expect(
      Array.from(marked).every((input) => (input as HTMLInputElement).value.includes('Restaurant')),
    ).toBe(true);
  });

  it('shows the "no meals" state once loading finishes with an empty meal library', async () => {
    const { fixture } = await setup({ meals: [] });
    await settle(fixture);

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Add a meal below before you can plan a week.',
    );
  });

  it('treats a meal library containing only archived meals as empty', async () => {
    const { fixture } = await setup({ meals: [meal({ isArchived: true })] });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Add a meal below before you can plan a week.');
    expect(compiled.querySelector('table')).toBeFalsy();
  });

  it('shows the translated error message when loading the plan fails, while still rendering the grid', async () => {
    const { fixture } = await setup({
      mealplans: { listMealPlan: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Unable to load the meal plan.');
    expect(pickerInput(compiled, today, 'Breakfast')).toBeTruthy();
  });

  it('shows the translated error message when loading the meal library fails', async () => {
    const { fixture } = await setup({
      mealplans: { listMeals: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    await settle(fixture);

    // The meal library shown in the grid comes straight from the shared mealplans.meals() signal
    // (independent of whether the listMeals() call that was supposed to refresh it succeeded), so
    // the grid still renders with the pre-seeded meals -- only the error banner should differ.
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Unable to load the meal plan.',
    );
  });

  it('requests the plan for the current 7-day window starting today', async () => {
    const { fixture, mealplans } = await setup();
    await settle(fixture);

    expect(mealplans.listMealPlan).toHaveBeenCalledWith(familyScope, today, addDays(today, 6));
    expect(mealplans.listMeals).toHaveBeenCalledWith(familyScope);
  });

  describe('assigning a meal', () => {
    it('calls assignMealToSlot with the scope, date, slot and mealId, and reflects the result', async () => {
      const { fixture, mealplans } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      openPicker(fixture, today, 'Lunch');
      mealOption(compiled, today, 'Lunch', 'Tacos').click();
      await settle(fixture);

      expect(mealplans.assignMealToSlot).toHaveBeenCalledExactlyOnceWith(
        familyScope,
        today,
        'Lunch',
        'meal-2',
        '',
      );
      expect(pickerInput(compiled, today, 'Lunch').value).toBe('🌮 Tacos');
    });

    it('does not reassign the slot when Enter is pressed after Escape closed the picker', async () => {
      const { fixture, mealplans } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async () => [
            entry({ slot: 'Lunch', mealId: 'meal-2', mealName: 'Tacos', icon: '🌮' }),
          ]),
        },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      openPicker(fixture, today, 'Lunch');
      const input = pickerInput(compiled, today, 'Lunch');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle(fixture);

      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
      expect(pickerInput(compiled, today, 'Lunch').value).toBe('🌮 Tacos');
    });

    it('sends empty notes -- the grid has no control for entering them', async () => {
      const { fixture, mealplans } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      openPicker(fixture, today, 'Breakfast');
      mealOption(compiled, today, 'Breakfast', 'Pancakes').click();
      await settle(fixture);

      // The grid has no notes control, so it always sends empty notes ("" means none) -- pinned
      // explicitly since it's easy to lose this by accident if a notes affordance is bolted on.
      expect(mealplans.assignMealToSlot).toHaveBeenCalledExactlyOnceWith(
        familyScope,
        today,
        'Breakfast',
        'meal-1',
        '',
      );
    });

    it('shows a translated error and leaves the slot unassigned when assignMealToSlot rejects', async () => {
      const { fixture } = await setup({
        mealplans: { assignMealToSlot: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      openPicker(fixture, today, 'Dinner');
      mealOption(compiled, today, 'Dinner', 'Tacos').click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to update the meal plan. Please try again.');
      expect(pickerInput(compiled, today, 'Dinner').value).toBe('');
    });
    it.each([
      { mealId: 'meal-2', action: 'assign' },
      { mealId: '', action: 'clear' },
    ])('ignores a $action for a past day', async ({ mealId }) => {
      const { fixture, mealplans } = await setup();
      await settle(fixture);

      await internals(fixture).onSlotChange(addDays(today, -1), 'Lunch', mealId);

      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
      expect(mealplans.clearMealSlot).not.toHaveBeenCalled();
    });

    it.each([
      { mealId: 'meal-2', action: 'assign' },
      { mealId: '', action: 'clear' },
    ])('ignores a $action in a read-only scope', async ({ mealId }) => {
      const { fixture, mealplans } = await setup({ scope: groupViewScope });
      await settle(fixture);

      await internals(fixture).onSlotChange(today, 'Lunch', mealId);

      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
      expect(mealplans.clearMealSlot).not.toHaveBeenCalled();
    });

    it('does not show a save result that finishes after the scope was switched', async () => {
      const save = deferred<MealPlanEntry>();
      const { fixture, mealplans } = await setup({
        mealplans: { assignMealToSlot: vi.fn(() => save.promise) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      const saving = internals(fixture).onSlotChange(today, 'Dinner', 'meal-2');
      fixture.componentRef.setInput('scope', otherFamilyScope);
      await settle(fixture);
      expect(mealplans.listMealPlan).toHaveBeenLastCalledWith(
        otherFamilyScope,
        expect.any(String),
        expect.any(String),
      );

      save.resolve(entry({ date: today, slot: 'Dinner', mealId: 'meal-2', mealName: 'Tacos' }));
      await saving;
      await settle(fixture);

      expect(pickerInput(compiled, today, 'Dinner').value).toBe('');
    });
  });

  describe('while a save is in flight', () => {
    it('disables only the picker of the slot being saved, until the save finishes', async () => {
      const save = deferred<MealPlanEntry>();
      const { fixture } = await setup({
        mealplans: { assignMealToSlot: vi.fn(() => save.promise) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      openPicker(fixture, today, 'Dinner');
      mealOption(compiled, today, 'Dinner', 'Tacos').click();
      fixture.detectChanges();

      expect(pickerInput(compiled, today, 'Dinner').disabled).toBe(true);
      expect(pickerInput(compiled, today, 'Lunch').disabled).toBe(false);

      save.resolve(entry({ date: today, slot: 'Dinner', mealId: 'meal-2', mealName: 'Tacos' }));
      await settle(fixture);

      expect(pickerInput(compiled, today, 'Dinner').disabled).toBe(false);
    });

    it.each([
      { name: 'family to another family', from: familyScope, to: otherFamilyScope },
      { name: 'group to another group', from: groupManageScope, to: otherGroupScope },
      { name: 'family to a group with the same id', from: familyScope, to: groupSameIdScope },
    ])('does not show a save error when switching $name', async ({ from, to }) => {
      const save = deferred<MealPlanEntry>();
      const { fixture } = await setup({
        scope: from,
        mealplans: { assignMealToSlot: vi.fn(() => save.promise) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      openPicker(fixture, today, 'Dinner');
      mealOption(compiled, today, 'Dinner', 'Tacos').click();
      fixture.detectChanges();

      fixture.componentRef.setInput('scope', to);
      await settle(fixture);
      save.reject(new Error('boom'));
      await settle(fixture);

      expect(compiled.textContent).not.toContain(updateError);
    });

    it('clears a save error when the week changes', async () => {
      const { fixture } = await setup({
        mealplans: { assignMealToSlot: vi.fn(async () => Promise.reject(new Error('boom'))) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      openPicker(fixture, today, 'Dinner');
      mealOption(compiled, today, 'Dinner', 'Tacos').click();
      await settle(fixture);
      expect(compiled.textContent).toContain(updateError);

      findButtonByText(compiled, 'Next week →')!.click();
      await settle(fixture);

      expect(compiled.textContent).not.toContain(updateError);
    });
  });

  describe('clearing an assignment', () => {
    it('calls clearMealSlot with the scope, date and slot, and removes the entry', async () => {
      const preassigned = entry({
        date: today,
        slot: 'Breakfast',
        mealId: 'meal-1',
        mealName: 'Pancakes',
        icon: '🥞',
      });
      const { fixture, mealplans } = await setup({
        mealplans: { listMealPlan: vi.fn(async () => [preassigned]) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(pickerInput(compiled, today, 'Breakfast').value).toBe('🥞 Pancakes');

      openPicker(fixture, today, 'Breakfast');
      mealOption(compiled, today, 'Breakfast', 'Not planned').click();
      await settle(fixture);

      expect(mealplans.clearMealSlot).toHaveBeenCalledExactlyOnceWith(
        familyScope,
        today,
        'Breakfast',
      );
      expect(pickerInput(compiled, today, 'Breakfast').value).toBe('');
    });

    it('shows a translated error and leaves the entry in place when clearMealSlot rejects', async () => {
      const preassigned = entry({
        date: today,
        slot: 'Breakfast',
        mealId: 'meal-1',
        mealName: 'Pancakes',
        icon: '🥞',
      });
      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async () => [preassigned]),
          clearMealSlot: vi.fn(async () => Promise.reject(new Error('boom'))),
        },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      openPicker(fixture, today, 'Breakfast');
      mealOption(compiled, today, 'Breakfast', 'Not planned').click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Unable to update the meal plan. Please try again.');
      expect(pickerInput(compiled, today, 'Breakfast').value).toBe('🥞 Pancakes');
    });
  });

  describe('date range navigation', () => {
    it('moves the visible week forward by 7 days and re-fetches that range', async () => {
      const { fixture, mealplans } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, 'Next week →')!.click();
      await settle(fixture);

      expect(mealplans.listMealPlan).toHaveBeenLastCalledWith(
        familyScope,
        addDays(today, 7),
        addDays(today, 13),
      );
    });

    it('moves the visible week backward by 7 days and re-fetches that range', async () => {
      const { fixture, mealplans } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      expect(mealplans.listMealPlan).toHaveBeenLastCalledWith(
        familyScope,
        addDays(today, -7),
        addDays(today, -1),
      );
    });

    it('marks a day before today as past and disables its meal picker', async () => {
      const { fixture } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('(past)');
      expect(pickerInput(compiled, addDays(today, -7), 'Breakfast').disabled).toBe(true);
    });

    it('refuses to open the picker (and never calls assignMealToSlot) for a past day', async () => {
      const { fixture, mealplans } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      const pastDate = addDays(today, -7);
      openPicker(fixture, pastDate, 'Breakfast');

      expect(cell(compiled, pastDate, 'Breakfast').querySelector('ul')).toBeFalsy();
      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
    });

    it('labels the seven day headers with the short weekday, month and day', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 0, 5, 12));
      try {
        const { fixture } = await setup();
        await settle(fixture);
        const compiled = fixture.nativeElement as HTMLElement;

        const headers = Array.from(compiled.querySelectorAll('table tbody th'));
        expect(headers).toHaveLength(7);
        expect(headers[0].textContent).toContain('Mon, Jan 5');
        expect(headers[6].textContent).toContain('Sun, Jan 11');
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('scope handling', () => {
    it('is not read-only for a family scope', async () => {
      const { fixture } = await setup({ scope: familyScope });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      expect(compiled.textContent).not.toContain('You have read-only access to this plan.');
      expect(pickerInput(compiled, today, 'Breakfast').disabled).toBe(false);
    });

    it('is not read-only for a group scope with Manage access', async () => {
      const { fixture } = await setup({ scope: groupManageScope });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      expect(compiled.textContent).not.toContain('You have read-only access to this plan.');
      expect(pickerInput(compiled, today, 'Breakfast').disabled).toBe(false);
    });

    it('is read-only for a group scope with only View access, disabling every picker', async () => {
      const { fixture, mealplans } = await setup({ scope: groupViewScope });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      expect(compiled.textContent).toContain('You have read-only access to this plan.');
      expect(pickerInput(compiled, today, 'Breakfast').disabled).toBe(true);

      openPicker(fixture, today, 'Breakfast');
      expect(cell(compiled, today, 'Breakfast').querySelector('ul')).toBeFalsy();
      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
    });

    it('requests the group-scoped plan and meal library rather than a family-scoped one', async () => {
      const { fixture, mealplans } = await setup({ scope: groupManageScope });
      await settle(fixture);

      expect(mealplans.listMealPlan).toHaveBeenCalledWith(
        groupManageScope,
        today,
        addDays(today, 6),
      );
      expect(mealplans.listMeals).toHaveBeenCalledWith(groupManageScope);
    });

    it('re-fetches with the new scope when the scope input changes', async () => {
      const { fixture, mealplans } = await setup({ scope: familyScope });
      await settle(fixture);

      fixture.componentRef.setInput('scope', groupManageScope);
      await settle(fixture);

      expect(mealplans.listMealPlan).toHaveBeenLastCalledWith(
        groupManageScope,
        today,
        addDays(today, 6),
      );
    });

    it('re-fetches exactly once when the child of a family scope changes', async () => {
      const { fixture, mealplans } = await setup({ scope: familyScope });
      await settle(fixture);

      fixture.componentRef.setInput('scope', otherFamilyScope);
      await settle(fixture);

      expect(mealplans.listMealPlan).toHaveBeenCalledTimes(2);
      expect(mealplans.listMealPlan).toHaveBeenLastCalledWith(
        otherFamilyScope,
        today,
        addDays(today, 6),
      );
    });

    it('re-fetches exactly once when the group of a group scope changes', async () => {
      const { fixture, mealplans } = await setup({ scope: groupManageScope });
      await settle(fixture);

      fixture.componentRef.setInput('scope', otherGroupScope);
      await settle(fixture);

      expect(mealplans.listMealPlan).toHaveBeenCalledTimes(2);
    });

    it('does not re-fetch when the language changes and only the day labels are redrawn', async () => {
      const { fixture, mealplans } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;
      const labelBefore = compiled.querySelector('tbody th')!.textContent;
      const planFetches = vi.mocked(mealplans.listMealPlan!).mock.calls.length;
      const mealFetches = vi.mocked(mealplans.listMeals!).mock.calls.length;

      await TestBed.inject(TranslationService).setLanguage('da');
      await settle(fixture);

      expect(compiled.querySelector('tbody th')!.textContent).not.toBe(labelBefore);
      expect(mealplans.listMealPlan).toHaveBeenCalledTimes(planFetches);
      expect(mealplans.listMeals).toHaveBeenCalledTimes(mealFetches);
    });
  });

  describe('sibling ratings on past days', () => {
    it("resolves a rating's child name for a past day in family scope", async () => {
      const children: ChildSummary[] = [
        {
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
        },
      ];

      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async (_scope, from: string) => [
            entry({
              date: from,
              slot: 'Breakfast',
              mealId: 'meal-1',
              allRatings: [
                { childId: 'child-1', stars: 4, comment: 'Yum', ratedAt: '2026-01-01T00:00:00Z' },
              ],
            }),
          ]),
        },
        guardians: { listMyChildren: vi.fn(async () => children) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('Sam:');
      expect(compiled.textContent).toContain('“Yum”');
    });

    it('falls back to the raw child id when the name cannot be resolved', async () => {
      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async (_scope, from: string) => [
            entry({
              date: from,
              slot: 'Breakfast',
              mealId: 'meal-1',
              allRatings: [
                {
                  childId: 'unresolved-child',
                  stars: 3,
                  comment: '',
                  ratedAt: '2026-01-01T00:00:00Z',
                },
              ],
            }),
          ]),
        },
        guardians: { listMyChildren: vi.fn(async () => []) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      expect(compiled.textContent).toContain('unresolved-child:');
    });

    it.each([
      { stars: 0, display: '☆☆☆☆☆' },
      { stars: 3, display: '★★★☆☆' },
      { stars: 5, display: '★★★★★' },
    ])('shows $stars stars as $display', async ({ stars, display }) => {
      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async (_scope, from: string) => [
            entry({
              date: from,
              slot: 'Breakfast',
              mealId: 'meal-1',
              allRatings: [
                { childId: 'child-1', stars, comment: '', ratedAt: '2026-01-01T00:00:00Z' },
              ],
            }),
          ]),
        },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      const starSpans = Array.from(compiled.querySelectorAll('table li span[aria-hidden="true"]'));
      expect(starSpans).toHaveLength(1);
      expect(starSpans[0].textContent).toBe(display);
      expect(starSpans[0].textContent).toHaveLength(5);
    });

    it('renders no rating list for a past entry without ratings', async () => {
      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async (_scope, from: string) => [
            entry({ date: from, slot: 'Breakfast', mealId: 'meal-1', allRatings: [] }),
          ]),
        },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      expect(compiled.querySelector('ul.mt-1')).toBeFalsy();
    });

    it('does not show ratings for a future day', async () => {
      const futureDate = addDays(today, 1);
      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async () => [
            entry({
              date: futureDate,
              slot: 'Breakfast',
              mealId: 'meal-1',
              allRatings: [
                { childId: 'child-1', stars: 4, comment: '', ratedAt: '2026-01-01T00:00:00Z' },
              ],
            }),
          ]),
        },
      });
      await settle(fixture);

      expect((fixture.nativeElement as HTMLElement).querySelector('ul.mt-1')).toBeFalsy();
    });

    it('does not show ratings for a group scope even on a past day', async () => {
      const { fixture } = await setup({
        scope: groupManageScope,
        mealplans: {
          listMealPlan: vi.fn(async (_scope, from: string) => [
            entry({
              date: from,
              slot: 'Breakfast',
              mealId: 'meal-1',
              allRatings: [
                { childId: 'child-1', stars: 4, comment: '', ratedAt: '2026-01-01T00:00:00Z' },
              ],
            }),
          ]),
        },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      expect(compiled.querySelector('ul.mt-1')).toBeFalsy();
    });
  });

  describe('day list (below xl)', () => {
    it('hides the table below xl except when printing, and the list from xl up and when printing', async () => {
      const { fixture } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      const tableWrapper = compiled.querySelector('table')!.parentElement!;
      expect(tableWrapper.classList).toContain('not-print:max-xl:hidden');
      const list = compiled.querySelector('ol')!;
      expect(list.classList).toContain('xl:hidden');
      expect(list.classList).toContain('print:hidden');
    });

    it('shows one block per day in the table’s order, each with the four labelled slots and a picker per slot', async () => {
      const { fixture } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      const rowLabels = Array.from(compiled.querySelectorAll('tbody tr > th')).map((th) =>
        th.textContent?.trim(),
      );
      const days = listDays(compiled);
      expect(days).toHaveLength(7);
      expect(days.map((day) => day.querySelector('h4')?.textContent?.trim())).toEqual(rowLabels);

      for (const day of days) {
        expect(Array.from(day.querySelectorAll('dt')).map((dt) => dt.textContent?.trim())).toEqual([
          'Breakfast',
          'Lunch',
          'Dinner',
          'Snack',
        ]);
        expect(day.querySelectorAll('dd app-meal-picker')).toHaveLength(4);
      }
    });

    it('shows the assigned meal in the matching list slot', async () => {
      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async () => [
            entry({ date: today, slot: 'Dinner', mealId: 'meal-2' }),
          ]),
        },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      expect(listSlot(compiled, 0, 'Dinner').querySelector('input')!.value).toBe('🌮 Tacos');
      expect(listSlot(compiled, 0, 'Lunch').querySelector('input')!.value).toBe('');
    });

    it('has no drag and drop, while the table keeps its drag handle', async () => {
      const { fixture } = await setup({
        mealplans: { listMealPlan: vi.fn(async () => [entry({ date: today, slot: 'Breakfast' })]) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      expect(compiled.querySelectorAll('table .cdk-drag-handle')).toHaveLength(1);
      const list = compiled.querySelector('ol')!;
      expect(list.querySelector('.cdk-drop-list, .cdk-drag, .cdk-drag-handle')).toBeNull();
      expect(list.textContent).not.toContain('⠿');
    });

    it('assigns a meal chosen in a list picker exactly as the table does, and both show it', async () => {
      const { fixture, mealplans } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;
      const slot = listSlot(compiled, 1, 'Snack');

      slot.querySelector('input')!.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      Array.from(slot.querySelectorAll<HTMLButtonElement>('ul li button'))
        .find((button) => button.textContent?.includes('Tacos'))!
        .click();
      await settle(fixture);

      const tomorrow = addDays(today, 1);
      expect(mealplans.assignMealToSlot).toHaveBeenCalledExactlyOnceWith(
        familyScope,
        tomorrow,
        'Snack',
        'meal-2',
        '',
      );
      expect(slot.querySelector('input')!.value).toBe('🌮 Tacos');
      expect(pickerInput(compiled, tomorrow, 'Snack').value).toBe('🌮 Tacos');
    });

    it('clears a slot from a list picker with the same clearMealSlot call as the table', async () => {
      const { fixture, mealplans } = await setup({
        mealplans: { listMealPlan: vi.fn(async () => [entry({ date: today, slot: 'Lunch' })]) },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;
      const slot = listSlot(compiled, 0, 'Lunch');

      slot.querySelector('input')!.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      Array.from(slot.querySelectorAll<HTMLButtonElement>('ul li button'))
        .find((button) => button.textContent?.includes('Not planned'))!
        .click();
      await settle(fixture);

      expect(mealplans.clearMealSlot).toHaveBeenCalledExactlyOnceWith(familyScope, today, 'Lunch');
      expect(pickerInput(compiled, today, 'Lunch').value).toBe('');
    });

    it('marks past days and disables their list pickers', async () => {
      const { fixture } = await setup();
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      const firstDay = listDays(compiled)[0];
      expect(firstDay.querySelector('h4')!.textContent).toContain('(past)');
      expect(listSlot(compiled, 0, 'Breakfast').querySelector('input')!.disabled).toBe(true);
    });

    it('disables every list picker for a read-only scope', async () => {
      const { fixture } = await setup({ scope: groupViewScope });
      await settle(fixture);
      const inputs = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('ol input'),
      );

      expect(inputs).toHaveLength(28);
      expect(inputs.every((input) => input.disabled)).toBe(true);
    });

    it('shows past-day sibling ratings in the list slot too', async () => {
      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async (_scope, from: string) => [
            entry({
              date: from,
              slot: 'Breakfast',
              allRatings: [
                { childId: 'child-9', stars: 2, comment: 'Meh', ratedAt: '2026-01-01T00:00:00Z' },
              ],
            }),
          ]),
        },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      findButtonByText(compiled, '← Previous week')!.click();
      await settle(fixture);

      expect(listSlot(compiled, 0, 'Breakfast').textContent).toContain('child-9:');
      expect(listSlot(compiled, 0, 'Breakfast').textContent).toContain('“Meh”');
    });
  });

  describe('dragging a meal between cells', () => {
    it('moves a meal onto an empty cell: assigns the target then clears the source', async () => {
      const source: SlotRef = { date: today, slot: 'Breakfast' };
      const target: SlotRef = { date: addDays(today, 1), slot: 'Lunch' };
      const sourceEntry = entry({
        date: source.date,
        slot: source.slot,
        mealId: 'meal-1',
        mealName: 'Pancakes',
        icon: '🥞',
      });

      const { fixture, mealplans } = await setup({
        mealplans: { listMealPlan: vi.fn(async () => [sourceEntry]) },
      });
      await settle(fixture);

      await internals(fixture).onMealDrop(dragEvent(source, target));
      await settle(fixture);

      expect(mealplans.assignMealToSlot).toHaveBeenCalledExactlyOnceWith(
        familyScope,
        target.date,
        target.slot,
        'meal-1',
        '',
      );
      expect(mealplans.clearMealSlot).toHaveBeenCalledExactlyOnceWith(
        familyScope,
        source.date,
        source.slot,
      );

      const compiled = fixture.nativeElement as HTMLElement;
      expect(pickerInput(compiled, target.date, target.slot).value).toBe('🥞 Pancakes');
      expect(pickerInput(compiled, source.date, source.slot).value).toBe('');
    });

    it('swaps two occupied cells rather than clearing either', async () => {
      const source: SlotRef = { date: today, slot: 'Breakfast' };
      const target: SlotRef = { date: today, slot: 'Lunch' };
      const sourceEntry = entry({
        date: source.date,
        slot: source.slot,
        mealId: 'meal-1',
        mealName: 'Pancakes',
        icon: '🥞',
      });
      const targetEntry = entry({
        date: target.date,
        slot: target.slot,
        mealId: 'meal-2',
        mealName: 'Tacos',
        icon: '🌮',
      });

      const { fixture, mealplans } = await setup({
        mealplans: { listMealPlan: vi.fn(async () => [sourceEntry, targetEntry]) },
      });
      await settle(fixture);

      await internals(fixture).onMealDrop(dragEvent(source, target));
      await settle(fixture);

      expect(mealplans.clearMealSlot).not.toHaveBeenCalled();
      expect(mealplans.assignMealToSlot).toHaveBeenCalledTimes(2);
      // Sequential, target first then source -- see the comment on onMealDrop in assign-mealplan.ts
      // about why these two writes are awaited one at a time rather than via Promise.all.
      expect(mealplans.assignMealToSlot).toHaveBeenNthCalledWith(
        1,
        familyScope,
        target.date,
        target.slot,
        'meal-1',
        '',
      );
      expect(mealplans.assignMealToSlot).toHaveBeenNthCalledWith(
        2,
        familyScope,
        source.date,
        source.slot,
        'meal-2',
        '',
      );

      const compiled = fixture.nativeElement as HTMLElement;
      expect(pickerInput(compiled, target.date, target.slot).value).toBe('🥞 Pancakes');
      expect(pickerInput(compiled, source.date, source.slot).value).toBe('🌮 Tacos');
    });

    it('does nothing when dropped back onto the same cell', async () => {
      const source: SlotRef = { date: today, slot: 'Breakfast' };
      const { fixture, mealplans } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async () => [
            entry({ date: today, slot: 'Breakfast', mealId: 'meal-1' }),
          ]),
        },
      });
      await settle(fixture);

      await internals(fixture).onMealDrop(dragEvent(source, source));

      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
      expect(mealplans.clearMealSlot).not.toHaveBeenCalled();
    });

    it('does nothing when the source cell has no meal assigned', async () => {
      const source: SlotRef = { date: today, slot: 'Breakfast' };
      const target: SlotRef = { date: today, slot: 'Lunch' };
      const { fixture, mealplans } = await setup(); // default listMealPlan returns no entries

      await settle(fixture);

      await internals(fixture).onMealDrop(dragEvent(source, target));

      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
    });

    it('does nothing when either side of the drag is a past day', async () => {
      const pastDate = addDays(today, -7);
      const source: SlotRef = { date: pastDate, slot: 'Breakfast' };
      const target: SlotRef = { date: pastDate, slot: 'Lunch' };
      const pastEntry = entry({ date: pastDate, slot: 'Breakfast', mealId: 'meal-1' });

      const { fixture, mealplans } = await setup({
        mealplans: { listMealPlan: vi.fn(async () => [pastEntry]) },
      });
      await settle(fixture);
      findButtonByText(fixture.nativeElement as HTMLElement, '← Previous week')!.click();
      await settle(fixture);

      await internals(fixture).onMealDrop(dragEvent(source, target));

      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
    });

    it('does nothing when the scope is read-only', async () => {
      const source: SlotRef = { date: today, slot: 'Breakfast' };
      const target: SlotRef = { date: today, slot: 'Lunch' };
      const sourceEntry = entry({ date: source.date, slot: source.slot, mealId: 'meal-1' });

      const { fixture, mealplans } = await setup({
        scope: groupViewScope,
        mealplans: { listMealPlan: vi.fn(async () => [sourceEntry]) },
      });
      await settle(fixture);

      await internals(fixture).onMealDrop(dragEvent(source, target));

      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
    });

    it('moves a meal to the same slot on another day', async () => {
      const source: SlotRef = { date: today, slot: 'Lunch' };
      const target: SlotRef = { date: addDays(today, 1), slot: 'Lunch' };
      const { fixture, mealplans } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async () => [
            entry({ date: source.date, slot: source.slot, mealId: 'meal-1' }),
          ]),
        },
      });
      await settle(fixture);

      // The UI cannot produce a mixed-week drag, so onMealDrop is called directly.
      await internals(fixture).onMealDrop(dragEvent(source, target));

      expect(mealplans.assignMealToSlot).toHaveBeenCalledExactlyOnceWith(
        familyScope,
        target.date,
        'Lunch',
        'meal-1',
        '',
      );
      expect(mealplans.clearMealSlot).toHaveBeenCalledExactlyOnceWith(
        familyScope,
        source.date,
        'Lunch',
      );
    });

    it('does nothing when a future cell is dropped onto a past day', async () => {
      const source: SlotRef = { date: today, slot: 'Breakfast' };
      const target: SlotRef = { date: addDays(today, -1), slot: 'Lunch' };
      const { fixture, mealplans } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async () => [
            entry({ date: source.date, slot: source.slot, mealId: 'meal-1' }),
          ]),
        },
      });
      await settle(fixture);

      await internals(fixture).onMealDrop(dragEvent(source, target));

      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
      expect(mealplans.clearMealSlot).not.toHaveBeenCalled();
    });

    it('shows the translated error when the drop fails to save', async () => {
      const source: SlotRef = { date: today, slot: 'Breakfast' };
      const target: SlotRef = { date: addDays(today, 1), slot: 'Lunch' };
      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async () => [
            entry({ date: source.date, slot: source.slot, mealId: 'meal-1' }),
          ]),
          assignMealToSlot: vi.fn(async () => Promise.reject(new Error('boom'))),
        },
      });
      await settle(fixture);

      await internals(fixture).onMealDrop(dragEvent(source, target));
      await settle(fixture);

      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        'Unable to update the meal plan. Please try again.',
      );
    });
  });

  describe('dropping a meal while the save is in flight', () => {
    it('disables the cell the meal came from until the save finishes', async () => {
      const source: SlotRef = { date: today, slot: 'Breakfast' };
      const target: SlotRef = { date: addDays(today, 1), slot: 'Lunch' };
      const save = deferred<MealPlanEntry>();
      const { fixture } = await setup({
        mealplans: {
          listMealPlan: vi.fn(async () => [
            entry({ date: source.date, slot: source.slot, mealId: 'meal-1' }),
          ]),
          assignMealToSlot: vi.fn(() => save.promise),
        },
      });
      await settle(fixture);
      const compiled = fixture.nativeElement as HTMLElement;

      const dropped = internals(fixture).onMealDrop(dragEvent(source, target));
      fixture.detectChanges();

      expect(pickerInput(compiled, source.date, source.slot).disabled).toBe(true);
      expect(pickerInput(compiled, today, 'Dinner').disabled).toBe(false);

      save.resolve(entry({ date: target.date, slot: target.slot, mealId: 'meal-1' }));
      await dropped;
      await settle(fixture);

      expect(pickerInput(compiled, source.date, source.slot).disabled).toBe(false);
    });
  });

  describe('Mealie shopping', () => {
    it('is absent without a connected family', async () => {
      const { fixture } = await setup();
      fixture.detectChanges();

      expect(
        (fixture.nativeElement as HTMLElement).querySelector('app-mealie-shopping'),
      ).toBeNull();
    });

    it('sends the shown week, today plus six days, and follows the week navigation', async () => {
      const { fixture } = await setup({ mealieChildId: 'child-1' });
      fixture.detectChanges();
      const shopping = () =>
        fixture.debugElement.query((el) => el.name === 'app-mealie-shopping')!
          .componentInstance as {
          childId: () => string;
          from: () => string;
          to: () => string;
        };
      const today = todayIsoDate();
      const inSixDays = (anchor: string) => {
        const [y, m, d] = anchor.split('-').map(Number);
        return toIsoDate(new Date(y, m - 1, d + 6));
      };

      expect(shopping().childId()).toBe('child-1');
      expect(shopping().from()).toBe(today);
      expect(shopping().to()).toBe(inSixDays(today));

      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
        .find((b) => b.textContent?.trim().startsWith('Next week'))!
        .click();
      fixture.detectChanges();

      const [y, m, d] = today.split('-').map(Number);
      const nextWeek = toIsoDate(new Date(y, m - 1, d + 7));
      expect(shopping().from()).toBe(nextWeek);
      expect(shopping().to()).toBe(inSixDays(nextWeek));
    });
  });
});
