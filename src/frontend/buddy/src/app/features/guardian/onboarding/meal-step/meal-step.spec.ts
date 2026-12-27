import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { addDaysIso, todayIsoDate } from '../../../../core/date-utils';
import { Meal, MealplansService } from '../../../../core/mealplans.service';
import {
  buttonByText,
  child,
  settle,
  setupWith,
  submit,
  typeInto,
} from '../../../../../testing/onboarding-fixture';
import { MealStep } from './meal-step';

function meal(overrides: Partial<Meal> = {}): Meal {
  return {
    id: 'meal-1',
    name: 'Pasta',
    description: '',
    icon: '🍝',
    color: '#f97316',
    isArchived: false,
    ratings: [],
    createdBy: 'me',
    lastModifiedBy: 'me',
    eatingOut: 'None',
    recipe: null,
    ...overrides,
  };
}

const pasta = meal();
const soup = meal({ id: 'meal-2', name: 'Soup' });

describe('MealStep', () => {
  async function setup(mealplans: Partial<MealplansService> = {}) {
    const stub: Partial<MealplansService> = {
      listMeals: vi.fn(async () => []),
      createMeal: vi.fn(async () => meal({ id: 'meal-new', name: 'Tacos' })),
      assignMealToSlot: vi.fn(async () => ({}) as never),
      getSharedGroup: vi.fn(async () => null),
      shareWithGroup: vi.fn(async () => {}),
      unshareFromGroup: vi.fn(async () => {}),
      ...mealplans,
    };

    await TestBed.configureTestingModule({
      imports: [MealStep],
      providers: [{ provide: MealplansService, useValue: stub }],
    }).compileComponents();

    const fixture = TestBed.createComponent(MealStep);
    fixture.componentRef.setInput('setup', setupWith({ children: [child()] }));
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    await settle(fixture);

    return { fixture, compiled: fixture.nativeElement as HTMLElement, mealplans: stub, changed };
  }

  const family = { kind: 'family', childId: 'child-1' };

  const mealNames = (compiled: HTMLElement): string[] =>
    Array.from(compiled.querySelectorAll<HTMLOptionElement>('#onboardingMealChoice option')).map(
      (option) => option.value,
    );

  const submitButton = (compiled: HTMLElement): HTMLButtonElement =>
    compiled.querySelector<HTMLButtonElement>('button[type="submit"]')!;

  // Each member is reached through the cast because the DOM cannot reach it: the reload trigger,
  // an unknown choice id and the date outside the window.
  interface MealStepInternals {
    meals: { reload(): boolean };
    mealChoice: { set(value: string): void };
    date: { set(value: string): void };
  }

  const internals = (fixture: { componentInstance: unknown }): MealStepInternals =>
    fixture.componentInstance as unknown as MealStepInternals;

  async function addNewMeal(fixture: Awaited<ReturnType<typeof setup>>['fixture']) {
    const compiled = fixture.nativeElement as HTMLElement;
    typeInto(compiled.querySelector<HTMLInputElement>('#onboardingMealName')!, 'Tacos');
    await settle(fixture);
    submit(compiled);
    await settle(fixture);
  }

  it('creates a meal in the family library and plans it for dinner today', async () => {
    const { fixture, compiled, mealplans, changed } = await setup();

    await addNewMeal(fixture);

    expect(mealplans.createMeal).toHaveBeenCalledWith(family, {
      name: 'Tacos',
      description: '',
      icon: '🍽️',
      color: '#f97316',
    });
    expect(mealplans.assignMealToSlot).toHaveBeenCalledWith(
      family,
      todayIsoDate(),
      'Dinner',
      'meal-new',
      '',
    );
    expect(compiled.textContent).toContain('Planned: Tacos');
    expect(changed).toHaveBeenCalled();
  });

  it('assigns the meal it already created when the retry follows a failed assignment', async () => {
    const assignMealToSlot = vi
      .fn()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValue({});
    const { fixture, compiled, mealplans } = await setup({ assignMealToSlot });

    await addNewMeal(fixture);
    expect(compiled.textContent).toContain('Unable to add the meal to the plan.');

    submit(compiled);
    await settle(fixture);

    expect(mealplans.createMeal).toHaveBeenCalledTimes(1);
    expect(assignMealToSlot).toHaveBeenLastCalledWith(
      family,
      todayIsoDate(),
      'Dinner',
      'meal-new',
      '',
    );
  });

  it('plans an existing meal without creating one', async () => {
    const { fixture, compiled, mealplans } = await setup({
      listMeals: vi.fn(async () => [meal()]),
    });

    expect(compiled.querySelector<HTMLSelectElement>('#onboardingMealChoice')!.value).toBe(
      'meal-1',
    );
    submit(compiled);
    await settle(fixture);

    expect(mealplans.createMeal).not.toHaveBeenCalled();
    expect(mealplans.assignMealToSlot).toHaveBeenCalledWith(
      family,
      todayIsoDate(),
      'Dinner',
      'meal-1',
      '',
    );
  });

  it('leaves group sharing off until the guardian turns it on', async () => {
    const { fixture, compiled, mealplans } = await setup();

    const toggle = compiled.querySelector<HTMLButtonElement>('button[role="switch"]')!;
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Share the meal plan with The Hansens');

    toggle.click();
    await settle(fixture);

    expect(mealplans.shareWithGroup).toHaveBeenCalledWith('child-1', 'group-1');
    expect(mealplans.getSharedGroup).toHaveBeenCalledTimes(2);
  });

  it('shows the meal of the day choices', async () => {
    const { compiled } = await setup();

    expect(buttonByText(compiled, 'Breakfast')).toBeDefined();
    const slots = compiled.querySelector('[role="radiogroup"][aria-label="Meal of the day"]')!;
    const checked = Array.from(slots.querySelectorAll('button[role="radio"]')).filter(
      (radio) => radio.getAttribute('aria-checked') === 'true',
    );
    expect(checked.map((radio) => radio.textContent?.trim())).toEqual(['Dinner']);
    expect(
      Array.from(slots.querySelectorAll('button[role="radio"]')).map((radio) =>
        radio.textContent?.trim(),
      ),
    ).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snack']);
  });

  it('hides archived meals from the choice list', async () => {
    const { compiled } = await setup({
      listMeals: vi.fn(async () => [
        pasta,
        meal({ id: 'meal-old', name: 'Old', isArchived: true }),
      ]),
    });

    expect(mealNames(compiled)).toEqual(['meal-1', 'new']);
    expect(compiled.textContent).not.toContain('Old');
    expect(compiled.querySelector<HTMLSelectElement>('#onboardingMealChoice')!.value).toBe(
      'meal-1',
    );
  });

  it('offers only a new meal while the library is still loading', async () => {
    // Safe only because settle() is timer-based: it does not wait for the pending promise.
    const { compiled } = await setup({ listMeals: vi.fn(() => new Promise<Meal[]>(() => {})) });

    expect(mealNames(compiled)).toEqual(['new']);
    expect(submitButton(compiled).disabled).toBe(true);
    expect(compiled.querySelector<HTMLSelectElement>('#onboardingMealChoice')!.value).toBe('new');
  });

  it('names the chosen meal of the day in the planned line', async () => {
    const { fixture, compiled } = await setup({ listMeals: vi.fn(async () => [pasta]) });

    buttonByText(compiled, 'Lunch')!.click();
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(compiled.querySelector('ul[role="status"] li')!.textContent).toContain('· Lunch');
  });

  it('only plans within the window the guide can find the meal in again', async () => {
    const { fixture, compiled, mealplans } = await setup({
      listMeals: vi.fn(async () => [meal()]),
    });

    internals(fixture).date.set(addDaysIso(todayIsoDate(), 30));
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(compiled.textContent).toContain('Pick a date between today and three weeks ahead.');
    expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
  });

  it('keeps the meal the guardian picked when the library reloads', async () => {
    const listMeals = vi
      .fn()
      .mockResolvedValueOnce([pasta, soup])
      .mockResolvedValue([pasta, soup, meal({ id: 'meal-3' })]);
    const { fixture, compiled } = await setup({ listMeals });
    const choice = compiled.querySelector<HTMLSelectElement>('#onboardingMealChoice')!;

    typeInto(choice, 'meal-2');
    await settle(fixture);
    submit(compiled);
    await settle(fixture);

    expect(choice.value).toBe('meal-2');
  });

  describe('submit guard', () => {
    it('is not submittable with nothing selected', async () => {
      const { fixture, compiled, mealplans } = await setup({
        listMeals: vi.fn(async () => [pasta, soup]),
      });

      expect(submitButton(compiled).disabled).toBe(true);
      submit(compiled);
      await settle(fixture);

      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();
      expect(mealplans.createMeal).not.toHaveBeenCalled();
    });

    it('requires a name for a new meal', async () => {
      const { fixture, compiled, mealplans } = await setup();
      const name = compiled.querySelector<HTMLInputElement>('#onboardingMealName')!;

      expect(submitButton(compiled).disabled).toBe(true);
      submit(compiled);
      await settle(fixture);
      expect(mealplans.createMeal).not.toHaveBeenCalled();

      typeInto(name, '   ');
      await settle(fixture);
      expect(submitButton(compiled).disabled).toBe(true);
      submit(compiled);
      await settle(fixture);
      expect(mealplans.createMeal).not.toHaveBeenCalled();
      expect(mealplans.assignMealToSlot).not.toHaveBeenCalled();

      typeInto(name, 'T');
      await settle(fixture);
      expect(submitButton(compiled).disabled).toBe(false);
    });

    it('does not require a name for an existing meal', async () => {
      const { fixture, compiled, mealplans } = await setup({
        listMeals: vi.fn(async () => [pasta]),
      });

      expect(submitButton(compiled).disabled).toBe(false);
      submit(compiled);
      await settle(fixture);

      expect(mealplans.assignMealToSlot).toHaveBeenCalledWith(
        family,
        todayIsoDate(),
        'Dinner',
        'meal-1',
        '',
      );
    });
  });

  describe('shared group state', () => {
    const toggleState = async (
      getSharedGroup: MealplansService['getSharedGroup'],
    ): Promise<string | null> => {
      const { compiled } = await setup({ getSharedGroup });
      return compiled.querySelector('button[role="switch"]')!.getAttribute('aria-checked');
    };

    it('shows sharing on for the setup group', async () => {
      expect(
        await toggleState(vi.fn(async () => ({ groupId: 'group-1', groupName: 'The Hansens' }))),
      ).toBe('true');
    });

    it('shows sharing off when the plan is shared with another group', async () => {
      expect(await toggleState(vi.fn(async () => ({ groupId: 'other', groupName: 'Else' })))).toBe(
        'false',
      );
    });

    it('shows sharing off when the plan is not shared', async () => {
      expect(await toggleState(vi.fn(async () => null))).toBe('false');
    });
  });

  describe('choice across reloads', () => {
    const third = meal({ id: 'meal-3', name: 'Third' });

    const choiceOf = (compiled: HTMLElement): HTMLSelectElement =>
      compiled.querySelector<HTMLSelectElement>('#onboardingMealChoice')!;

    async function reloadTo(fixture: Awaited<ReturnType<typeof setup>>['fixture']): Promise<void> {
      internals(fixture).meals.reload();
      await settle(fixture);
    }

    it('starts with no choice and a disabled placeholder when several meals exist', async () => {
      const { compiled } = await setup({ listMeals: vi.fn(async () => [pasta, soup]) });

      const placeholder = compiled.querySelector<HTMLOptionElement>(
        '#onboardingMealChoice option[value=""]',
      );
      expect(choiceOf(compiled).value).toBe('');
      expect(placeholder).not.toBeNull();
      expect(placeholder!.disabled).toBe(true);
      expect(mealNames(compiled)).toEqual(['', 'meal-1', 'meal-2', 'new']);
      expect(submitButton(compiled).disabled).toBe(true);
    });

    it('does not pick a meal for the guardian when the library shrinks to one', async () => {
      const listMeals = vi.fn().mockResolvedValueOnce([pasta, soup]).mockResolvedValue([pasta]);
      const { fixture, compiled } = await setup({ listMeals });

      await reloadTo(fixture);

      expect(choiceOf(compiled).value).toBe('');
      expect(submitButton(compiled).disabled).toBe(true);
    });

    it('keeps a new meal choice, and its name input, when the library reloads', async () => {
      const listMeals = vi.fn().mockResolvedValueOnce([pasta, soup]).mockResolvedValue([pasta]);
      const { fixture, compiled } = await setup({ listMeals });

      typeInto(choiceOf(compiled), 'new');
      await settle(fixture);
      await reloadTo(fixture);

      expect(choiceOf(compiled).value).toBe('new');
      expect(compiled.querySelector('#onboardingMealName')).not.toBeNull();
    });

    it('falls back to no choice when the picked meal leaves a library of several', async () => {
      const listMeals = vi
        .fn()
        .mockResolvedValueOnce([pasta, soup])
        .mockResolvedValue([pasta, third]);
      const { fixture, compiled } = await setup({ listMeals });

      typeInto(choiceOf(compiled), 'meal-2');
      await settle(fixture);
      await reloadTo(fixture);

      expect(choiceOf(compiled).value).toBe('');
    });

    it('falls back to the only meal left when the picked meal leaves the library', async () => {
      const listMeals = vi.fn().mockResolvedValueOnce([pasta, soup]).mockResolvedValue([pasta]);
      const { fixture, compiled } = await setup({ listMeals });

      typeInto(choiceOf(compiled), 'meal-2');
      await settle(fixture);
      await reloadTo(fixture);

      expect(choiceOf(compiled).value).toBe('meal-1');
    });

    it('picks the first meal that appears after an empty library, not a new meal', async () => {
      const listMeals = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([pasta]);
      const { fixture, compiled } = await setup({ listMeals });
      expect(choiceOf(compiled).value).toBe('new');

      await reloadTo(fixture);

      expect(choiceOf(compiled).value).toBe('meal-1');
    });
  });

  describe('after assigning', () => {
    it('clears the name, reloads the library and creates the next meal fresh', async () => {
      const second = meal({ id: 'meal-2', name: 'Soup' });
      const createMeal = vi
        .fn()
        .mockResolvedValueOnce(meal({ id: 'meal-new', name: 'Tacos' }))
        .mockResolvedValueOnce(second);
      const { fixture, compiled, mealplans } = await setup({ createMeal });
      const name = () => compiled.querySelector<HTMLInputElement>('#onboardingMealName')!;

      await addNewMeal(fixture);

      expect(mealplans.listMeals).toHaveBeenCalledTimes(2);
      expect(name().value).toBe('');

      typeInto(name(), 'Soup');
      await settle(fixture);
      submit(compiled);
      await settle(fixture);

      expect(createMeal).toHaveBeenCalledTimes(2);
      expect(createMeal).toHaveBeenLastCalledWith(
        family,
        expect.objectContaining({ name: 'Soup' }),
      );
      expect(mealplans.assignMealToSlot).toHaveBeenLastCalledWith(
        family,
        todayIsoDate(),
        'Dinner',
        'meal-2',
        '',
      );
    });
  });

  describe('sharing toggle', () => {
    const shared = () => vi.fn(async () => ({ groupId: 'group-1', groupName: 'The Hansens' }));
    const toggleOf = (compiled: HTMLElement): HTMLButtonElement =>
      compiled.querySelector<HTMLButtonElement>('button[role="switch"]')!;

    it('unshares when switched off', async () => {
      const { fixture, compiled, mealplans } = await setup({ getSharedGroup: shared() });
      expect(toggleOf(compiled).getAttribute('aria-checked')).toBe('true');

      toggleOf(compiled).click();
      await settle(fixture);

      expect(mealplans.unshareFromGroup).toHaveBeenCalledWith('child-1', 'group-1');
      expect(mealplans.shareWithGroup).not.toHaveBeenCalled();
      expect(mealplans.getSharedGroup).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['share', {}],
      ['unshare', { getSharedGroup: shared() }],
    ])('shows a message when the %s call fails', async (direction, extra) => {
      const failing = vi.fn(async () => {
        throw new HttpErrorResponse({ status: 500 });
      });
      const { fixture, compiled, mealplans } = await setup({
        ...extra,
        [direction === 'share' ? 'shareWithGroup' : 'unshareFromGroup']: failing,
      });

      toggleOf(compiled).click();
      await settle(fixture);

      const block = toggleOf(compiled).closest('app-toggle')!.parentElement!;
      expect(block.querySelector('[role="alert"]')!.textContent?.trim()).toBe(
        'Unable to change sharing.',
      );
      expect(mealplans.getSharedGroup).toHaveBeenCalledTimes(1);
    });
  });

  describe('existing meal lookup', () => {
    const plannedLine = (compiled: HTMLElement): string =>
      compiled.querySelector('ul[role="status"] li')!.textContent!.trim();

    it('plans the picked meal under its own name', async () => {
      const { fixture, compiled, mealplans } = await setup({
        listMeals: vi.fn(async () => [pasta, soup]),
      });

      typeInto(compiled.querySelector<HTMLSelectElement>('#onboardingMealChoice')!, 'meal-2');
      await settle(fixture);
      submit(compiled);
      await settle(fixture);

      expect(mealplans.assignMealToSlot).toHaveBeenCalledWith(
        family,
        todayIsoDate(),
        'Dinner',
        'meal-2',
        '',
      );
      expect(plannedLine(compiled).startsWith('Planned: Soup,')).toBe(true);
    });

    it('falls back to an empty name for an unknown meal id', async () => {
      const { fixture, compiled, mealplans } = await setup({
        listMeals: vi.fn(async () => [pasta]),
      });

      internals(fixture).mealChoice.set('ghost');
      await settle(fixture);
      submit(compiled);
      await settle(fixture);

      expect(mealplans.assignMealToSlot).toHaveBeenCalledWith(
        family,
        todayIsoDate(),
        'Dinner',
        'ghost',
        '',
      );
      const line = plannedLine(compiled);
      expect(line.startsWith('Planned: ,')).toBe(true);
      expect(line).not.toContain('undefined');
      expect(line).not.toContain('null');
      expect(compiled.querySelector('[role="alert"]')).toBeNull();
    });
  });

  describe('new meal payload', () => {
    const create = async (icon: string | null, name = 'Tacos') => {
      const { fixture, compiled, mealplans } = await setup();
      if (icon !== null) {
        typeInto(compiled.querySelector<HTMLInputElement>('#onboardingMealIcon')!, icon);
      }
      typeInto(compiled.querySelector<HTMLInputElement>('#onboardingMealName')!, name);
      await settle(fixture);
      submit(compiled);
      await settle(fixture);
      return mealplans.createMeal as ReturnType<typeof vi.fn>;
    };

    it('trims the name', async () => {
      const createMeal = await create(null, '  Tacos  ');

      expect(createMeal).toHaveBeenCalledWith(family, expect.objectContaining({ name: 'Tacos' }));
    });

    it('trims a typed icon', async () => {
      const createMeal = await create('  🥗  ');

      expect(createMeal).toHaveBeenCalledWith(family, expect.objectContaining({ icon: '🥗' }));
    });

    it.each(['', '   '])('falls back to the default icon for %j', async (icon) => {
      const createMeal = await create(icon);

      expect(createMeal).toHaveBeenCalledWith(family, expect.objectContaining({ icon: '🍽️' }));
    });
  });
});
