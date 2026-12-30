import { Component, computed, input, output } from '@angular/core';

import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { TaskTemplate } from '../../../../core/task-library.service';
import { DropdownSize } from '../../../../core/dropdown-position';
import { iconText } from '../../../../core/pictograms';
import { type PickerLabel } from '../../../../core/picker-query';
import { SearchPicker } from '../../../../core/picker';
import { Icon } from '../../../../shared/icon/icon';
import { Backdrop } from '../../../../shared/backdrop/backdrop';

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
  imports: [Backdrop, Icon, TranslatePipe],
  templateUrl: './task-picker.html',
})
export class TaskPicker extends SearchPicker<TaskTemplate> {
  readonly templates = input.required<TaskTemplate[]>();
  readonly templateId = input('');

  readonly templateIdChange = output<string>();

  protected readonly listSize = LIST_SIZE;

  protected readonly selectedTemplate = computed(
    () => this.templates().find((template) => template.id === this.templateId()) ?? null,
  );

  // What the closed field shows: the selected template's icon and name, or nothing.
  protected readonly selection = computed((): PickerLabel => {
    const template = this.selectedTemplate();
    return { icon: template ? iconText(template.icon) : '', name: template?.name ?? '' };
  });

  protected readonly filteredTemplates = computed((): TaskTemplate[] => {
    const query = this.query().trim().toLowerCase();

    if (!query) {
      return this.templates();
    }

    return this.templates().filter((template) => template.name.toLowerCase().includes(query));
  });

  protected readonly matches = this.filteredTemplates;

  protected choose(template: TaskTemplate | null): void {
    if ((template?.id ?? '') !== this.templateId()) {
      this.templateIdChange.emit(template?.id ?? '');
    }
  }

  protected selectTemplate(template: TaskTemplate | null): void {
    this.pick(template);
  }

  protected summary(template: TaskTemplate): string {
    return formatDuration(template.totalDurationMinutes);
  }
}
