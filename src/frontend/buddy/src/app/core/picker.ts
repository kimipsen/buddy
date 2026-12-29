import {
  Directive,
  ElementRef,
  HostListener,
  Signal,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { DropdownSize, dropdownPosition } from './dropdown-position';
import { closedQuery, type PickerLabel } from './picker-query';

// The searchable dropdown shared by MealPicker and TaskPicker: a text input that opens a
// fixed-position list, filters it as the user types, and closes on Escape, a click outside or a pick.
// A subclass supplies its own inputs, template and the four hooks below.
@Directive()
export abstract class SearchPicker<T> {
  readonly disabled = input(false);

  protected readonly elementRef = inject(ElementRef<HTMLElement>);

  protected readonly queryInput = viewChild.required<ElementRef<HTMLInputElement>>('queryInput');
  protected readonly list = viewChild<ElementRef<HTMLElement>>('list');

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly dropdownStyle = signal<Record<string, string>>({});

  // The list's height and narrowest width, in px; see dropdownPosition.
  protected abstract readonly listSize: DropdownSize;
  // What the closed field shows: the selection's icon and name, or nothing.
  protected abstract readonly selection: Signal<PickerLabel>;
  // The items the list offers for the current query, in the order Enter picks from.
  protected abstract readonly matches: Signal<T[]>;
  // Called after the dropdown closed with the picked item, or null for "none". Emits the new id when
  // it differs from the current one.
  protected abstract choose(item: T | null): void;

  protected readonly selectionLabel = computed(() => {
    const { icon, name } = this.selection();
    return [icon, name].filter(Boolean).join(' ');
  });

  protected readonly displayValue = computed(() =>
    this.open() ? this.query() : this.selectionLabel(),
  );

  protected openDropdown(): void {
    if (this.disabled()) {
      return;
    }

    this.query.set('');
    this.open.set(true);

    this.dropdownStyle.set(
      dropdownPosition(this.elementRef.nativeElement.getBoundingClientRect(), this.listSize, {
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
    const query = this.open() ? value : closedQuery(value, this.selection(), false);
    if (!this.open()) {
      this.openDropdown();
    }
    this.query.set(query);
  }

  protected pick(item: T | null): void {
    this.closeDropdown();
    this.choose(item);
  }

  protected selectFirstMatch(event: Event): void {
    // closeDropdown() empties the query, so on a closed picker the "first match" would be the
    // first item of the whole library, not something the user chose.
    if (!this.open()) {
      return;
    }

    // Enter picks an item, it must not also submit an enclosing form. With nothing matching it is
    // swallowed too, so the form keeps its old selection.
    event.preventDefault();

    const [first] = this.matches();

    if (first) {
      this.pick(first);
    }
  }
}
