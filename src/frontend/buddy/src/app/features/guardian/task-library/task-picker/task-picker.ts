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
import { TaskTemplate } from '../../../../core/task-library.service';
import { DropdownSize, dropdownPosition } from '../../../../core/dropdown-position';
import { iconText } from '../../../../core/pictograms';
import { closedQuery, type PickerLabel } from '../../../../core/picker-query';
import { Icon } from '../../../../shared/icon/icon';

// The list's height (max-h-56) and narrowest width, in px; see dropdownPosition.
const LIST_SIZE: DropdownSize = { maxHeight: 224, minWidth: 256 };

// Formats a whole-minutes duration for display (e.g. "35m", "1h", "1h 30m") -- same convention as
// ManageTasks's own formatDuration, duplicated rather than shared since neither component imports
// from the other and this is the only place besides ManageTasks that needs it.
function formatDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes}m`;
  }

  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

// Closely mirrors MealPicker's searchable-dropdown contract (templates/templateId/disabled
// inputs, templateIdChange output, open/query/dropdownStyle signal state, fixed-position
// dropdown positioned off the trigger's bounding rect) -- see meal-picker.ts. Additionally shows
// each result's subtask count and total duration, since unlike a Meal a TaskTemplate has a
// nested, sizeable subtask collection worth surfacing before picking it.
@Component({
  selector: 'app-task-picker',
  imports: [Icon, TranslatePipe],
  templateUrl: './task-picker.html',
})
export class TaskPicker {
  readonly templates = input.required<TaskTemplate[]>();
  readonly templateId = input('');
  readonly disabled = input(false);

  readonly templateIdChange = output<string>();

  private readonly elementRef = inject(ElementRef<HTMLElement>);

  private readonly queryInput = viewChild.required<ElementRef<HTMLInputElement>>('queryInput');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly dropdownStyle = signal<Record<string, string>>({});

  protected readonly selectedTemplate = computed(
    () => this.templates().find((template) => template.id === this.templateId()) ?? null,
  );

  // What the closed field shows: the selected template's icon and name, or nothing.
  private readonly selectionParts = computed((): PickerLabel => {
    const template = this.selectedTemplate();
    return { icon: template ? iconText(template.icon) : '', name: template?.name ?? '' };
  });

  private readonly selectionLabel = computed(() => {
    const { icon, name } = this.selectionParts();
    return [icon, name].filter(Boolean).join(' ');
  });

  protected readonly displayValue = computed(() =>
    this.open() ? this.query() : this.selectionLabel(),
  );

  protected readonly filteredTemplates = computed((): TaskTemplate[] => {
    const query = this.query().trim().toLowerCase();

    if (!query) {
      return this.templates();
    }

    return this.templates().filter((template) => template.name.toLowerCase().includes(query));
  });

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

  protected selectTemplate(template: TaskTemplate | null): void {
    this.closeDropdown();

    if ((template?.id ?? '') !== this.templateId()) {
      this.templateIdChange.emit(template?.id ?? '');
    }
  }

  protected selectFirstMatch(event: Event): void {
    // closeDropdown() empties the query, so on a closed picker the "first match" would be the
    // first template of the whole library, not something the user chose.
    if (!this.open()) {
      return;
    }

    // The picker lives inside forms (new calendar item): Enter picks a routine, it must not also
    // submit the form. With nothing matching it is swallowed too, so the form keeps its old routine.
    event.preventDefault();

    const [first] = this.filteredTemplates();

    if (first) {
      this.selectTemplate(first);
    }
  }

  protected summary(template: TaskTemplate): string {
    return formatDuration(template.totalDurationMinutes);
  }
}
