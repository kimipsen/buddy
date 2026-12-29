import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { EATING_OUT_NONE, Meal } from '../../../../core/mealplans.service';
import { DropdownSize, dropdownPosition } from '../../../../core/dropdown-position';
import { iconText } from '../../../../core/pictograms';
import { closedQuery, type PickerLabel } from '../../../../core/picker-query';
import { Icon } from '../../../../shared/icon/icon';

// The list's height (max-h-56) and narrowest width, in px; see dropdownPosition.
const LIST_SIZE: DropdownSize = { maxHeight: 224, minWidth: 192 };

@Component({
  selector: 'app-meal-picker',
  imports: [Icon, NgTemplateOutlet, TranslatePipe],
  templateUrl: './meal-picker.html',
})
export class MealPicker {
  readonly meals = input.required<Meal[]>();
  readonly mealId = input('');
  readonly disabled = input(false);
  // The slot holds an eating-out meal: the input is styled and labelled so the guardian sees at a
  // glance that the family is out (docs/backend/analysis/eating-out-meals.md).
  readonly eatingOut = input(false);
  // Mealie is connected: meals linked to a recipe carry the same "Mealie" chip as in the meal list,
  // so they stand apart from Buddy-only meals.
  readonly showRecipes = input(false);

  readonly mealIdChange = output<string>();

  private readonly elementRef = inject(ElementRef<HTMLElement>);

  private readonly queryInput = viewChild.required<ElementRef<HTMLInputElement>>('queryInput');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly dropdownStyle = signal<Record<string, string>>({});

  protected readonly selectedMeal = computed(
    () => this.meals().find((meal) => meal.id === this.mealId()) ?? null,
  );

  // What the closed field shows: the selected meal's icon and name, or nothing.
  private readonly selectionParts = computed((): PickerLabel => {
    const meal = this.selectedMeal();
    return { icon: meal ? iconText(meal.icon) : '', name: meal?.name ?? '' };
  });

  private readonly selectionLabel = computed(() => {
    const { icon, name } = this.selectionParts();
    return [icon, name].filter(Boolean).join(' ');
  });

  protected readonly displayValue = computed(() =>
    this.open() ? this.query() : this.selectionLabel(),
  );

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

  protected openDropdown(): void {
    if (this.disabled()) {
      return;
    }

    this.query.set('');
    this.open.set(true);

    this.dropdownStyle.set(
      dropdownPosition(this.elementRef.nativeElement.getBoundingClientRect(), LIST_SIZE, {
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
  }

  protected closeDropdown(): void {
    this.open.set(false);
    this.query.set('');
  }

  // Escape from the input or from an option inside the list. If focus is on an option it is about
  // to be removed, so hand it back to the input first; that refocus re-runs openDropdown(), which
  // is harmless because the dropdown is closed straight after.
  @HostListener('keydown.escape')
  protected onEscape(): void {
    // Stryker disable next-line ConditionalExpression,BlockStatement: equivalent -- on a closed picker closeDropdown() only clears a query that is not shown (displayValue falls back to the selection) and that openDropdown() resets anyway
    if (!this.open()) {
      return;
    }

    if (this.list()?.nativeElement.contains(document.activeElement)) {
      this.queryInput().nativeElement.focus();
    }

    this.closeDropdown();
  }

  protected onQueryInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    const query = this.open() ? value : closedQuery(value, this.selectionParts(), false);
    if (!this.open()) {
      this.openDropdown();
    }
    this.query.set(query);
  }

  protected selectMeal(meal: Meal | null): void {
    this.closeDropdown();

    if ((meal?.id ?? '') !== this.mealId()) {
      this.mealIdChange.emit(meal?.id ?? '');
    }
  }

  protected selectFirstMatch(event: Event): void {
    // closeDropdown() empties the query, so on a closed picker the "first match" would be the
    // first meal of the whole library, not something the user chose.
    if (!this.open()) {
      return;
    }

    // Enter picks a meal, it must not also submit an enclosing form. With nothing matching it is
    // swallowed too, so the form keeps its old meal.
    event.preventDefault();

    const [first] = this.filteredMeals();

    if (first) {
      this.selectMeal(first);
    }
  }
}
