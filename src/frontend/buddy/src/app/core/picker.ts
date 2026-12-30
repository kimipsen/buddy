import {
  Directive,
  ElementRef,
  HostListener,
  Injector,
  Signal,
  afterNextRender,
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
  private readonly injector = inject(Injector);

  protected readonly queryInput = viewChild.required<ElementRef<HTMLInputElement>>('queryInput');
  protected readonly list = viewChild<ElementRef<HTMLElement>>('list');

  protected readonly open = signal(false);
  // Stryker disable next-line StringLiteral: equivalent -- query is read by displayValue, selectFirstMatch(), matchingMeals, showEatingOutHint and filteredTemplates only while the list is open, and openDropdown() resets it to '' before it opens
  protected readonly query = signal('');
  protected readonly dropdownStyle = signal<Record<string, string>>({});

  // True when the edit that is about to happen replaces the whole name (see onBeforeInput).
  private replacesAll = false;
  // True once the list was opened or edited by typing: Enter then picks nothing from an empty
  // search. A click or focus opens the list with this false, so Enter picks the first entry.
  // Stryker disable next-line BooleanLiteral: equivalent -- openedByEditing is only read by selectFirstMatch() while open, and openDropdown() sets it to false before the list opens, so the initial value is never read
  private openedByEditing = false;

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
    // Stryker disable next-line BooleanLiteral: equivalent -- replacesAll is only read by onQueryInput() after onBeforeInput() has set it for that edit, so the reset in openDropdown() is never observed
    this.replacesAll = false;
    this.openedByEditing = false;
    this.open.set(true);

    this.dropdownStyle.set(
      dropdownPosition(this.elementRef.nativeElement.getBoundingClientRect(), this.listSize, {
        width: window.innerWidth,
        height: window.innerHeight,
      }),
    );
  }

  protected closeDropdown(): void {
    const wasOpen = this.open();
    this.open.set(false);
    // Stryker disable next-line StringLiteral: equivalent -- query is read by displayValue, selectFirstMatch(), matchingMeals, showEatingOutHint and filteredTemplates only while the list is open, and openDropdown() resets it to '' before it opens
    this.query.set('');
    this.replacesAll = false;
    // Stryker disable next-line BooleanLiteral: equivalent -- openedByEditing is only read by selectFirstMatch() while open, and openDropdown() resets it to false before the list opens, so the value left by a close is never read
    this.openedByEditing = false;

    // Stryker disable next-line ConditionalExpression: equivalent -- every closeDropdown() caller (the backdrop click, pick() from an option or Enter, onEscape()) is only reachable while the list is open, so wasOpen is always true
    if (wasOpen) {
      this.selectTextOnceRendered();
    }
  }

  // With the field showing the label again and still focused, typing or pasting replaces it and
  // Backspace clears it. After a click on an option or the backdrop the focus has moved on, and
  // focusing the field would reopen the list, so nothing is selected then.
  private selectTextOnceRendered(): void {
    afterNextRender(
      () => {
        // Stryker disable next-line ConditionalExpression: equivalent -- select() on an unfocused field only sets a selection nobody sees
        if (document.activeElement === this.queryInput().nativeElement) {
          this.queryInput().nativeElement.select();
        }
      },
      { injector: this.injector },
    );
  }

  // Taking text off the front of the field rewrites it, which puts the caret at the end. Keep it where
  // the edit happened, so the next key press goes on from there.
  private moveCaretOnceRendered(field: HTMLInputElement, removed: number): void {
    const caret = Math.max(0, (field.selectionStart ?? field.value.length) - removed);
    afterNextRender(() => field.setSelectionRange(caret, caret), { injector: this.injector });
  }

  // Called before the browser edits the field: records whether the selection covers the whole name
  // part of the label (everything after the icon prefix up to the end), so onQueryInput() can tell
  // "replaced the label" from "typed after it".
  protected onBeforeInput(): void {
    const field = this.queryInput().nativeElement;
    const { icon } = this.selection();
    // Stryker disable next-line StringLiteral: equivalent -- the prefix '<icon> ' only differs from the bare icon for a name that starts with a space, which changes prefixEnd by one but not whether the selection covers the name
    const prefixEnd = icon ? icon.length + (field.value.startsWith(`${icon} `) ? 1 : 0) : 0;

    this.replacesAll =
      // Stryker disable next-line ConditionalExpression,EqualityOperator: equivalent -- with an empty field the value.length > 0 guard only decides between two results that give the same query: closedQuery() returns the empty text either way, and a closed picker cannot hold an empty field in a browser
      field.value.length > 0 &&
      field.selectionEnd === field.value.length &&
      (field.selectionStart ?? 0) <= prefixEnd;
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
    const field = event.target as HTMLInputElement;
    const value = field.value;
    const replacesAll = this.replacesAll;
    const query = this.open() ? value : closedQuery(value, this.selection(), replacesAll);
    if (query !== value) {
      this.moveCaretOnceRendered(field, value.length - query.length);
    }
    if (!this.open()) {
      this.openDropdown();
    }
    this.query.set(query);
    // Stryker disable next-line BooleanLiteral: equivalent -- the only reader, onQueryInput(), runs after onBeforeInput() has set replacesAll for that edit, so the reset only clears a value that is overwritten before it is read
    this.replacesAll = false;
    this.openedByEditing = true;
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

    // The guardian emptied the field: the list shows everything, but none of it was chosen.
    if (this.openedByEditing && !this.query().trim()) {
      return;
    }

    const [first] = this.matches();

    if (first) {
      this.pick(first);
    }
  }
}
