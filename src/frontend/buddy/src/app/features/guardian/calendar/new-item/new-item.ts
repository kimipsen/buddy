import { Component, computed, effect, inject, linkedSignal, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { FeaturesService } from '../../../../core/features.service';
import {
  AssignableMember,
  CalendarItemKind,
  CalendarRole,
  CalendarSummary,
  CalendarsService,
  DatePart,
  RecurrenceFrequency,
  RecurrenceRuleRequest,
  Weekday,
} from '../../../../core/calendars.service';
import {
  addDaysIso,
  addMinutesToTime,
  DAYS_OF_WEEK,
  dayOfWeekAt,
  dayOfWeekIndex,
  parseIsoDate,
  shiftRangeEnd,
  todayIsoDate,
} from '../../../../core/date-utils';
import { ChildSummary, GuardiansService } from '../../../../core/guardians.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../../core/i18n/translation.service';
import { TaskLibraryService, TaskTemplate } from '../../../../core/task-library.service';
import { createAction } from '../../../../shared/action-state/action-state';
import { Card } from '../../../../shared/card/card';
import { ColorSwatchPicker } from '../../../../shared/color-swatch-picker/color-swatch-picker';
import { DateSelect } from '../../../../shared/date-select/date-select';
import { IconPicker } from '../../../../shared/icon-picker/icon-picker';
import { Page } from '../../../../shared/page/page';
import {
  SegmentedControl,
  SegmentedControlOption,
} from '../../../../shared/segmented-control/segmented-control';
import { Stepper } from '../../../../shared/stepper/stepper';
import { TimeSelect } from '../../../../shared/time-select/time-select';
import { Toggle } from '../../../../shared/toggle/toggle';
import { TaskPicker } from '../../task-library/task-picker/task-picker';
import { AlarmPicker, keepAlarmPresets } from '../agenda/alarm-picker/alarm-picker';
import { calendarViewParams, defaultStartDate, parseCalendarView } from '../calendar-period';

export type NewTaskSource = 'manual' | 'template';

const EVENT_KIND = 'Event' satisfies CalendarItemKind;
const TASK_KIND = 'Task' satisfies CalendarItemKind;
// The same tiers CalendarAuthorization.CheckContribute accepts.
const CONTRIBUTE_ROLES: readonly CalendarRole[] = ['Owner', 'Contributor'];
const DEFAULT_COLOR = '#f43f5e';

// The create form's Repeat choice: 'none' posts no recurrence rule at all.
export type RepeatChoice = RecurrenceFrequency | 'none';

const DAILY: RecurrenceFrequency = 'Daily';
const WEEKLY: RecurrenceFrequency = 'Weekly';

// The daily weekday toggles, Monday first, with the translation keys of their visible
// abbreviation and their accessible full name.
export const WEEKDAY_TOGGLES: readonly { day: Weekday; shortKey: string; nameKey: string }[] = [
  {
    day: 'Monday',
    shortKey: 'calendar.agenda.form.repeat.weekdays.monShort',
    nameKey: 'calendar.agenda.form.repeat.weekdays.mon',
  },
  {
    day: 'Tuesday',
    shortKey: 'calendar.agenda.form.repeat.weekdays.tueShort',
    nameKey: 'calendar.agenda.form.repeat.weekdays.tue',
  },
  {
    day: 'Wednesday',
    shortKey: 'calendar.agenda.form.repeat.weekdays.wedShort',
    nameKey: 'calendar.agenda.form.repeat.weekdays.wed',
  },
  {
    day: 'Thursday',
    shortKey: 'calendar.agenda.form.repeat.weekdays.thuShort',
    nameKey: 'calendar.agenda.form.repeat.weekdays.thu',
  },
  {
    day: 'Friday',
    shortKey: 'calendar.agenda.form.repeat.weekdays.friShort',
    nameKey: 'calendar.agenda.form.repeat.weekdays.fri',
  },
  {
    day: 'Saturday',
    shortKey: 'calendar.agenda.form.repeat.weekdays.satShort',
    nameKey: 'calendar.agenda.form.repeat.weekdays.sat',
  },
  {
    day: 'Sunday',
    shortKey: 'calendar.agenda.form.repeat.weekdays.sunShort',
    nameKey: 'calendar.agenda.form.repeat.weekdays.sun',
  },
];

const ALL_WEEKDAYS: readonly Weekday[] = DAYS_OF_WEEK;

function toDatePart(date: string, time: string): DatePart {
  return { date, time: `${time}:00` };
}

// Formats a whole-minutes duration for display (e.g. "35m", "1h", "1h 30m") -- same convention as
// ManageTasks's and TaskPicker's own formatDuration, duplicated rather than shared since none of
// the three components import from another.
function formatDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes}m`;
  }

  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

@Component({
  selector: 'app-guardian-calendar-new',
  imports: [
    FormsModule,
    TranslatePipe,
    Page,
    Card,
    IconPicker,
    ColorSwatchPicker,
    DateSelect,
    SegmentedControl,
    Stepper,
    TimeSelect,
    Toggle,
    TaskPicker,
    AlarmPicker,
  ],
  templateUrl: './new-item.html',
})
export class GuardianCalendarNew {
  protected readonly features = inject(FeaturesService);

  private readonly calendars = inject(CalendarsService);
  private readonly translation = inject(TranslationService);
  private readonly guardians = inject(GuardiansService);
  private readonly taskLibrary = inject(TaskLibraryService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly eventKind = EVENT_KIND;
  protected readonly taskKind = TASK_KIND;

  protected readonly itemKindOptions = computed<SegmentedControlOption<CalendarItemKind>[]>(() => [
    { value: EVENT_KIND, label: this.translation.translate('calendar.agenda.form.kind.event') },
    { value: TASK_KIND, label: this.translation.translate('calendar.agenda.form.kind.task') },
  ]);

  // The calendar view and period the guardian came from. `handedOver` is false on a direct open,
  // which then returns to the bare calendar URL.
  private readonly handed = parseCalendarView(this.route.snapshot.queryParamMap);
  private readonly startDate = defaultStartDate(this.handed.view, this.handed.date, todayIsoDate());

  protected readonly returnParams = computed(() =>
    this.handed.handedOver ? calendarViewParams(this.handed.view, this.handed.date) : null,
  );

  protected readonly calendarList = resource({ loader: () => this.calendars.listMyCalendars() });
  // value() throws while the resource is in its error state, hence the hasValue() guard.
  private readonly myCalendars = computed<CalendarSummary[]>(() =>
    this.calendarList.hasValue() ? this.calendarList.value() : [],
  );
  protected readonly eligibleCalendars = computed<CalendarSummary[]>(() =>
    this.myCalendars().filter((calendar) => CONTRIBUTE_ROLES.includes(calendar.role)),
  );

  // Defaults to the first calendar the guardian can contribute to, once one has loaded; a pick
  // (or that default) is kept across later loads.
  protected readonly newCalendarId = linkedSignal<CalendarSummary[], string>({
    source: this.eligibleCalendars,
    computation: (eligible, previous) => {
      const picked = previous?.value ?? '';
      return picked !== '' ? picked : (eligible[0]?.id ?? '');
    },
  });
  protected readonly newKind = signal<CalendarItemKind>(EVENT_KIND);
  protected readonly newTitle = signal('');
  // Empty means "inherit the selected calendar's icon" -- see calendarIconFor().
  protected readonly newIcon = signal('');
  protected readonly newColor = signal(DEFAULT_COLOR);
  protected readonly newStartDate = signal(this.startDate);
  protected readonly newStartTime = signal('09:00');
  protected readonly newEndDate = signal(this.startDate);
  protected readonly newEndTime = signal('10:00');
  protected readonly newDueDate = signal(this.startDate);
  protected readonly newDueTime = signal('09:00');
  protected readonly newIsAllDay = signal(false);
  protected readonly newAlarms = signal<number[]>([]);
  protected readonly newRepeat = signal<RepeatChoice>('none');
  protected readonly newIntervalCount = signal(1);
  protected readonly newUntil = signal('');
  // null until the guardian touches a weekday toggle: a daily rule then runs every day and a
  // weekly one on the start date's weekday (what the backend does with no weekdays). Reset when
  // the Repeat choice changes.
  protected readonly newWeekdays = signal<readonly Weekday[] | null>(null);
  protected readonly weekdayToggles = WEEKDAY_TOGGLES;
  private readonly seedWeekday = computed<Weekday | null>(() => {
    const day = parseIsoDate(
      this.newKind() === EVENT_KIND ? this.newStartDate() : this.newDueDate(),
    ).getDay();

    return Number.isNaN(day) ? null : dayOfWeekAt(day);
  });
  protected readonly shownWeekdays = computed<readonly Weekday[]>(() => {
    const explicit = this.newWeekdays();

    if (explicit) {
      return explicit;
    }

    if (this.newRepeat() === DAILY) {
      return ALL_WEEKDAYS;
    }

    const seed = this.seedWeekday();

    return seed === null ? [] : [seed];
  });
  protected readonly showsWeekdays = computed(
    () => this.newRepeat() === DAILY || this.newRepeat() === WEEKLY,
  );
  // A daily rule limited to some weekdays steps one day at a time (the backend requires it), so
  // the "Every" stepper is hidden while any day is off. A weekly rule keeps it (every N weeks).
  protected readonly weekdaysFiltered = computed(
    () => this.newRepeat() === DAILY && this.shownWeekdays().length < ALL_WEEKDAYS.length,
  );
  // Stryker disable next-line StringLiteral: the newCalendarId effect sets it to '' on its first run, before anything reads it
  protected readonly newAssignedTo = signal('');
  protected readonly creating = createAction();

  // Only meaningful when newKind() === TASK_KIND -- 'template' swaps the free-form title/icon/
  // color entry for a TaskPicker over the selected assignee's TaskLibrary and posts through
  // scheduleTaskFromTemplate instead of createItem. See setTaskSource/onTemplateSelected/createItem.
  protected readonly newTaskSource = signal<NewTaskSource>('manual');
  protected readonly newTaskTemplateId = signal('');

  // Shown (and announced) after "Save and add another"; any change to a form field, or the next
  // submit, clears it.
  protected readonly confirmation = linkedSignal<unknown[], string>({
    source: () => [
      this.newCalendarId(),
      this.newKind(),
      this.newTitle(),
      this.newIcon(),
      this.newColor(),
      this.newStartDate(),
      this.newStartTime(),
      this.newEndDate(),
      this.newEndTime(),
      this.newDueDate(),
      this.newDueTime(),
      this.newIsAllDay(),
      this.newAlarms(),
      this.newRepeat(),
      this.newIntervalCount(),
      this.newUntil(),
      this.newWeekdays(),
      this.newAssignedTo(),
      this.newTaskSource(),
      this.newTaskTemplateId(),
    ],
    computation: () => '',
  });
  // Reads straight from the shared service state (like ManageTasks/AssignMealplan), filtered to
  // what's actually schedulable -- an archived template can still be listed here transiently right
  // after this component's own initial fetch races a manage-tasks tab archiving one, but never
  // offered as a pick.
  protected readonly taskTemplates = computed(() =>
    this.taskLibrary.templates().filter((template) => !template.isArchived),
  );

  protected readonly selectedTaskTemplate = computed(() =>
    this.taskTemplates().find((template) => template.id === this.newTaskTemplateId()),
  );

  // A packing list's items are all due when the child leaves the house, so its time reads
  // "Leave by" (docs/backend/analysis/packing-checklists.md, Frontend).
  protected readonly newDueTimeLabel = computed(() =>
    // Stryker disable next-line ConditionalExpression: in manual mode no template is ever selected (setTaskSource('manual') clears it), so the source check can't change the label
    this.newTaskSource() === 'template' && this.selectedTaskTemplate()?.kind === 'Checklist'
      ? 'taskLibrary.leaveBy'
      : 'calendar.agenda.form.dueTimeLabel',
  );

  protected readonly assignableMembers = signal<AssignableMember[]>([]);
  // Used only to tell whether the selected assignee is one of the guardian's own children (and
  // if so, which childId) -- AssignableMember carries no child/guardian discriminator of its own.
  private readonly children = resource({ loader: () => this.loadChildren() });

  protected readonly canSubmit = computed(() => {
    if (!this.newCalendarId() || !this.newTitle().trim() || !this.newColor().trim()) {
      return false;
    }

    if (this.showsWeekdays() && this.shownWeekdays().length === 0) {
      return false;
    }

    if (this.newKind() === TASK_KIND && this.newTaskSource() === 'template') {
      return this.newTaskTemplateId().trim() !== '' && this.newDueDate().trim() !== '';
    }

    return this.newKind() === EVENT_KIND
      ? this.newStartDate().trim() !== '' && this.newEndDate().trim() !== ''
      : this.newDueDate().trim() !== '';
  });

  constructor() {
    effect(() => {
      // The assignable set is per-calendar (group membership differs by calendar), so a previous
      // selection may no longer be valid once the calendar changes -- clear it here rather than
      // in resetForm(), which only runs after a successful submit.
      const calendarId = this.newCalendarId();
      this.newAssignedTo.set('');
      void this.loadAssignableMembers(calendarId);
    });

    effect(() => {
      // A TaskTemplate belongs to exactly one child, so the picker has to track whichever
      // assignee is currently selected rather than always showing one fixed child's templates.
      // A non-child assignee (a guardian) or "unassigned" has no template library of its own here
      // -- scheduleTaskFromTemplate falls back to the caller (this guardian) as the owning pivot
      // when unassigned, and guardians never own templates themselves -- so those cases clear the
      // list instead of leaving the previous assignee's templates showing.
      const child = (this.children.value() ?? []).find(
        (candidate) => candidate.id === this.newAssignedTo(),
      );

      if (child && this.features.enabled('taskLibrary')) {
        void this.taskLibrary.listTaskTemplates(child.id);
      } else {
        this.taskLibrary.clearTemplates();
      }
    });
  }

  protected formatDuration(totalMinutes: number): string {
    return formatDuration(totalMinutes);
  }

  // The picked template's total subtask duration applied to the currently chosen due time, so the
  // guardian can see when the task is expected to finish before submitting.
  protected templateEndTime(template: TaskTemplate): string {
    return addMinutesToTime(this.newDueTime(), template.totalDurationMinutes);
  }

  protected setNewIsAllDay(isAllDay: boolean): void {
    this.newIsAllDay.set(isAllDay);
    this.newAlarms.update((alarms) => keepAlarmPresets(alarms, isAllDay));
  }

  // 'manual' is the default and only ever needs clearing newTaskTemplateId (so a leftover pick
  // never lingers into a later template-mode visit); switching *into* 'template' additionally
  // forces isAllDay off -- a template-scheduled task is never all-day (see scheduleTaskFromTemplate
  // below), so a stray `true` left over from manual-mode editing would otherwise hide the due-time
  // picker without actually taking effect.
  protected setTaskSource(source: NewTaskSource): void {
    this.newTaskSource.set(source);

    if (source === 'manual') {
      this.newTaskTemplateId.set('');
    } else {
      this.setNewIsAllDay(false);
    }
  }

  // Pre-fills title/icon/color from the picked template -- a one-time copy, not a live binding,
  // so the guardian can still edit them afterward without the picker fighting back.
  protected onTemplateSelected(templateId: string): void {
    this.newTaskTemplateId.set(templateId);

    const template = this.taskTemplates().find((candidate) => candidate.id === templateId);

    if (template) {
      this.newTitle.set(template.name);
      this.newIcon.set(template.icon);
      this.newColor.set(template.color);
    }
  }

  // Same as setEditStart, for the create form.
  protected setNewStart(date: string, time: string): void {
    const end = shiftRangeEnd(
      { date: this.newStartDate(), time: this.newStartTime() },
      { date, time },
      { date: this.newEndDate(), time: this.newEndTime() },
    );
    this.newStartDate.set(date);
    this.newStartTime.set(time);
    this.newEndDate.set(end.date);
    this.newEndTime.set(end.time);
  }

  // Creates the item without touching the form. True on success, false when the request failed
  // (the error is then in `creating`) or the form isn't submittable.
  protected async submit(): Promise<boolean> {
    if (!this.canSubmit() || this.creating.busy()) {
      return false;
    }

    this.confirmation.set('');

    const calendarId = this.newCalendarId();
    const kind = this.newKind();

    return this.creating.run(
      true,
      async () => {
        if (kind === TASK_KIND && this.newTaskSource() === 'template') {
          await this.createTaskFromTemplate(calendarId);
        } else {
          await this.createManualItem(calendarId, kind);
        }
      },
      'calendar.agenda.form.createError',
    );
  }

  protected async save(): Promise<void> {
    if (await this.submit()) {
      await this.router.navigate(['/guardian/calendar'], { queryParams: this.returnParams() });
    }
  }

  protected async saveAndAddAnother(): Promise<void> {
    const title = this.newTitle().trim();

    if (!(await this.submit())) {
      return;
    }

    this.resetForm(this.keptDate());
    this.confirmation.set(this.translation.translate('calendar.newItem.added', { title }));
    document.getElementById('itemTitle')?.focus();
  }

  protected cancel(): void {
    void this.router.navigate(['/guardian/calendar'], { queryParams: this.returnParams() });
  }

  // Event: its start date; task: its due date.
  private keptDate(): string {
    return this.newKind() === EVENT_KIND ? this.newStartDate() : this.newDueDate();
  }

  private async createTaskFromTemplate(calendarId: string): Promise<void> {
    await this.calendars.scheduleTaskFromTemplate(calendarId, {
      taskTemplateId: this.newTaskTemplateId(),
      startDate: this.newDueDate(),
      startTime: `${this.newDueTime()}:00`,
      recurrence: this.buildRecurrence(),
      assignedTo: this.newAssignedTo() || null,
      title: this.newTitle().trim(),
      icon: this.newIcon().trim() || null,
      color: this.newColor().trim(),
      alarms: this.newAlarms(),
    });
  }

  private async createManualItem(calendarId: string, kind: CalendarItemKind): Promise<void> {
    const isAllDay = this.newIsAllDay();

    // The end date shown/entered is inclusive for an all-day event -- store it exclusive.
    const startTime = isAllDay ? '00:00' : this.newStartTime();
    const endTime = isAllDay ? '00:00' : this.newEndTime();
    const endDate = isAllDay ? addDaysIso(this.newEndDate(), 1) : this.newEndDate();
    const dueTime = isAllDay ? '00:00' : this.newDueTime();

    await this.calendars.createItem(calendarId, {
      title: this.newTitle().trim(),
      icon: this.newIcon().trim() || null,
      color: this.newColor().trim(),
      schedule:
        kind === EVENT_KIND
          ? {
              kind: 0,
              startsAt: toDatePart(this.newStartDate(), startTime),
              endsAt: toDatePart(endDate, endTime),
              isAllDay,
            }
          : {
              kind: 1,
              dueDate: toDatePart(this.newDueDate(), dueTime),
              isAllDay,
              assignedTo: this.newAssignedTo() || null,
            },
      recurrence: this.buildRecurrence(),
      alarms: this.newAlarms(),
    });
  }

  private buildRecurrence(): RecurrenceRuleRequest | null {
    const frequency = this.newRepeat();

    if (frequency === 'none') {
      return null;
    }

    const filtered = this.weekdaysFiltered();
    const explicitWeekly = frequency === WEEKLY && this.newWeekdays() !== null;

    return {
      frequency,
      intervalCount: filtered ? 1 : this.newIntervalCount(),
      until: this.newUntil().trim() || null,
      weekdays:
        filtered || explicitWeekly
          ? [...this.shownWeekdays()].sort((a, b) => dayOfWeekIndex(a) - dayOfWeekIndex(b))
          : null,
    };
  }

  protected chooseRepeat(choice: RepeatChoice): void {
    this.newRepeat.set(choice);
    this.newWeekdays.set(null);
  }

  protected isWeekdayOn(day: Weekday): boolean {
    return this.shownWeekdays().includes(day);
  }

  protected toggleWeekday(day: Weekday): void {
    const days = this.shownWeekdays();
    this.newWeekdays.set(days.includes(day) ? days.filter((d) => d !== day) : [...days, day]);
  }

  private async loadAssignableMembers(calendarId: string): Promise<void> {
    if (!calendarId) {
      this.assignableMembers.set([]);
      return;
    }

    try {
      this.assignableMembers.set(await this.calendars.listAssignableMembers(calendarId));
    } catch {
      // The assignee picker is a nice-to-have on the create form -- if this fails, task creation
      // still works, just without the option to assign it to someone.
      this.assignableMembers.set([]);
    }
  }

  // What a blank icon input resolves to -- shown as its placeholder so leaving it empty visibly
  // means "use the calendar's icon". Falls back to the backend's own default (Calendar.DefaultIcon)
  // for the brief window before myCalendars() has loaded.
  protected calendarIconFor(calendarId: string): string {
    return this.myCalendars().find((calendar) => calendar.id === calendarId)?.icon ?? '📅';
  }

  private async loadChildren(): Promise<ChildSummary[]> {
    try {
      return await this.guardians.listMyChildren();
    } catch {
      // The template picker is a nice-to-have on the create form -- if this fails, manual task
      // creation still works, just without template-based scheduling as an option.
      return [];
    }
  }

  private resetForm(date: string): void {
    this.newTitle.set('');
    this.newIcon.set('');
    this.newColor.set(DEFAULT_COLOR);
    this.newStartDate.set(date);
    this.newStartTime.set('09:00');
    this.newEndDate.set(date);
    this.newEndTime.set('10:00');
    this.newDueDate.set(date);
    this.newDueTime.set('09:00');
    this.newIsAllDay.set(false);
    this.newAlarms.set([]);
    this.newRepeat.set('none');
    this.newIntervalCount.set(1);
    this.newUntil.set('');
    // Stryker disable next-line CallExpression: the repeat is now 'none', nothing reads newWeekdays while it is, and chooseRepeat() clears it before the repeat changes
    this.newWeekdays.set(null);
    this.newAssignedTo.set('');
    this.newTaskSource.set('manual');
    this.newTaskTemplateId.set('');
  }
}
