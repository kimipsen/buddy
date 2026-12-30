import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';

import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { EATING_OUT_NONE, Meal } from '../../../../core/mealplans.service';
import { DropdownSize } from '../../../../core/dropdown-position';
import { iconText } from '../../../../core/pictograms';
import { type PickerLabel } from '../../../../core/picker-query';
import { SearchPicker } from '../../../../core/picker';
import { Icon } from '../../../../shared/icon/icon';
import { Backdrop } from '../../../../shared/backdrop/backdrop';

// The list's height (max-h-56) and narrowest width, in px; see dropdownPosition.
const LIST_SIZE: DropdownSize = { maxHeight: 224, minWidth: 192 };

@Component({
  selector: 'app-meal-picker',
  imports: [Backdrop, Icon, NgTemplateOutlet, TranslatePipe],
  templateUrl: './meal-picker.html',
})
export class MealPicker extends SearchPicker<Meal> {
  readonly meals = input.required<Meal[]>();
  readonly mealId = input('');
  // The slot holds an eating-out meal: the input is styled and labelled so the guardian sees at a
  // glance that the family is out (docs/backend/analysis/eating-out-meals.md).
  readonly eatingOut = input(false);
  // Mealie is connected: meals linked to a recipe carry the same "Mealie" chip as in the meal list,
  // so they stand apart from Buddy-only meals.
  readonly showRecipes = input(false);

  readonly mealIdChange = output<string>();

  protected readonly listSize = LIST_SIZE;

  protected readonly selectedMeal = computed(
    () => this.meals().find((meal) => meal.id === this.mealId()) ?? null,
  );

  // What the closed field shows: the selected meal's icon and name, or nothing.
  protected readonly selection = computed((): PickerLabel => {
    const meal = this.selectedMeal();
    return { icon: meal ? iconText(meal.icon) : '', name: meal?.name ?? '' };
  });

  private readonly matchingMeals = computed((): Meal[] => {
    const query = this.query().trim().toLowerCase();

    // Stryker disable next-line ConditionalExpression,BlockStatement: an empty query matches every meal in the filter below, so the early return is only an optimisation
    if (!query) {
      return this.meals();
    }

    return this.meals().filter((meal) => meal.name.toLowerCase().includes(query));
  });

  // Eating-out meals are listed under their own heading below the home meals, so picking
  // "Restaurant" is a deliberate choice rather than a typo away from "Ramen".
  protected readonly homeMeals = computed(() =>
    this.matchingMeals().filter((meal) => meal.eatingOut === EATING_OUT_NONE),
  );
  protected readonly eatingOutMeals = computed(() =>
    this.matchingMeals().filter((meal) => meal.eatingOut !== EATING_OUT_NONE),
  );
  // With no eating-out meals at all, an unfiltered list shows the group with a hint on how to add
  // one; while searching, the empty group is left out.
  protected readonly showEatingOutHint = computed(
    () => !this.query().trim() && this.meals().every((meal) => meal.eatingOut === EATING_OUT_NONE),
  );
  protected readonly filteredMeals = computed((): Meal[] => [
    ...this.homeMeals(),
    ...this.eatingOutMeals(),
  ]);

  protected readonly matches = this.filteredMeals;

  protected choose(meal: Meal | null): void {
    if ((meal?.id ?? '') !== this.mealId()) {
      this.mealIdChange.emit(meal?.id ?? '');
    }
  }

  protected selectMeal(meal: Meal | null): void {
    this.pick(meal);
  }
}
