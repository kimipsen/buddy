import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { firstAndLast } from '../../../../core/array-utils';
import {
  CalendarItemKind,
  CalendarOccurrence,
  CalendarRole,
  CalendarSummary,
  CalendarsService,
  DatePart,
} from '../../../../core/calendars.service';
import {
  addDaysIso,
  buildDateRangeIso,
  buildMonthGridIso,
  parseIsoDate,
  shiftMonthIso,
  shiftRangeEnd,
  startOfWeekIso,
  toIsoDateInTimeZone,
  toTimeInTimeZone,
  todayIsoDate,
} from '../../../../core/date-utils';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../../core/i18n/translation.service';
import {
  AgendaEntry,
  TaskRun,
  compareOccurrences,
  groupTaskRuns,
  isTaskRun,
  occurrenceKey,
} from '../../../../core/task-run';
import { UsersService } from '../../../../core/users.service';
import { UserDatePipe } from '../../../../core/user-date.pipe';
import { createAction } from '../../../../shared/action-state/action-state';
import { ColorSwatchPicker } from '../../../../shared/color-swatch-picker/color-swatch-picker';
import { DateSelect } from '../../../../shared/date-select/date-select';
import { TimeSelect } from '../../../../shared/time-select/time-select';
import { Toggle } from '../../../../shared/toggle/toggle';
import { MonthGrid } from './month-grid/month-grid';
import {
  calendarViewParams,
  DAYS_AHEAD,
  parseCalendarView,
  ViewMode,
  VIEW_MODES,
  WORKWEEK_DAYS,
} from '../calendar-period';
import { Card } from '../../../../shared/card/card';
import { AlarmPicker, keepAlarmPresets, sameAlarms } from './alarm-picker/alarm-picker';
import { Icon } from '../../../../shared/icon/icon';
import { IconPicker } from '../../../../shared/icon-picker/icon-picker';

const EVENT_KIND = 'Event' satisfies CalendarItemKind;
const TASK_KIND = 'Task' satisfies CalendarItemKind;
// The same tiers CalendarAuthorization.CheckContribute accepts.
const CONTRIBUTE_ROLES: readonly CalendarRole[] = ['Owner', 'Contributor'];

export interface AgendaDay {
  date: string;
  label: string;
  // Only meaningful for month-grid days -- undefined everywhere else.
  isCurrentMonth?: boolean;
}

export type { ViewMode };

// What one load of the visible range returns: the guardian's calendars and the range's occurrences.
interface LoadedWeek {
  myCalendars: CalendarSummary[];
  occurrences: CalendarOccurrence[];
}

const NOTHING_LOADED: LoadedWeek = { myCalendars: [], occurrences: [] };

function labeledDay(isoDate: string, locale: string): AgendaDay {
  return {
    date: isoDate,
    label: parseIsoDate(isoDate).toLocaleDateString(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }),
  };
}

function buildLabeledDays(startIsoDate: string, dayCount: number, locale: string): AgendaDay[] {
  return buildDateRangeIso(startIsoDate, dayCount).map((date) => labeledDay(date, locale));
}

// Rolling window from the anchor date, unchanged from the screen's original (and still default)
// behavior -- deliberately not Monday-aligned, see docs/frontend/analysis/
// guardian-full-calendar-views.md's "Scope decision" for why Week keeps this instead of matching
// Work week/Month's calendar-aligned windowing.
function buildDays(anchorIsoDate: string, locale: string): AgendaDay[] {
  return buildLabeledDays(anchorIsoDate, DAYS_AHEAD, locale);
}

function buildMonthDays(anchorIsoDate: string): AgendaDay[] {
  const anchorMonth = parseIsoDate(anchorIsoDate).getMonth();

  return buildMonthGridIso(anchorIsoDate).map((date) => ({
    date,
    label: String(parseIsoDate(date).getDate()),
    isCurrentMonth: parseIsoDate(date).getMonth() === anchorMonth,
  }));
}

function instantFor(occurrence: CalendarOccurrence): Date {
  return new Date(occurrence.sortAt);
}

function toDatePart(date: string, time: string): DatePart {
  return { date, time: `${time}:00` };
}

@Component({
  selector: 'app-calendar-agenda',
  imports: [
    IconPicker,
    Icon,
    FormsModule,
    TranslatePipe,
    UserDatePipe,
    ColorSwatchPicker,
    DateSelect,
    TimeSelect,
    Toggle,
    MonthGrid,
    Card,
    AlarmPicker,
    RouterLink,
  ],
  templateUrl: './agenda.html',
})
export class CalendarAgenda {
  private readonly calendars = inject(CalendarsService);
  private readonly users = inject(UsersService);
  private readonly translation = inject(TranslationService);

  protected readonly eventKind = EVENT_KIND;
  protected readonly taskKind = TASK_KIND;
  protected readonly today = todayIsoDate();

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  // The view and period are read from the URL once, here. After that the signals are the source of
  // truth and are only written back to the URL (see the effect in the constructor); later URL
  // changes are deliberately not subscribed to.
  private readonly initialView = parseCalendarView(this.route.snapshot.queryParamMap);

  protected readonly anchorDate = signal(this.initialView.date);
  protected readonly viewMode = signal<ViewMode>(this.initialView.view);
  protected readonly viewModes: readonly ViewMode[] = VIEW_MODES;

  // The rendered day list for Day/Work week/Week, and the full month grid (including
  // leading/trailing days from adjacent months) for Month -- also the sole source of the fetch
  // range in `range` below, which just reads the first/last date here regardless of mode.
  protected readonly days = computed(() => {
    const anchor = this.anchorDate();
    const locale = this.translation.language();

    switch (this.viewMode()) {
      case 'day':
        return buildLabeledDays(anchor, 1, locale);
      case 'workweek':
        return buildLabeledDays(startOfWeekIso(anchor), WORKWEEK_DAYS, locale);
      case 'week':
        return buildDays(anchor, locale);
      case 'month':
        return buildMonthDays(anchor);
    }
  });

  // Mon-Sun headers for the month grid, computed once here since MonthGrid has no locale of its
  // own -- the first seven days() entries in month mode are always a complete Monday-start week.
  // Only the month grid reads it, so it's never computed in the other views.
  protected readonly weekdayLabels = computed(() => {
    const locale = this.translation.language();
    return this.days()
      .slice(0, 7)
      .map((day) => parseIsoDate(day.date).toLocaleDateString(locale, { weekday: 'short' }));
  });

  protected readonly viewTitle = computed(() => {
    switch (this.viewMode()) {
      case 'day':
        return this.translation.translate('calendar.agenda.dayTitle', {
          date: parseIsoDate(this.anchorDate()).toLocaleDateString(this.translation.language(), {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          }),
        });
      case 'workweek':
        return this.translation.translate('calendar.agenda.workweekTitle');
      case 'week':
        // Unchanged from the screen's original single view -- see the "Scope decision" note in
        // docs/frontend/analysis/guardian-full-calendar-views.md.
        return this.translation.translate('calendar.agenda.title');
      case 'month':
        return this.translation.translate('calendar.agenda.monthTitle', {
          month: parseIsoDate(this.anchorDate()).toLocaleDateString(this.translation.language(), {
            month: 'long',
            year: 'numeric',
          }),
        });
    }
  });

  protected readonly previousLabelKey = computed(
    () =>
      ({
        day: 'calendar.agenda.previousDay',
        workweek: 'calendar.agenda.previousWeek',
        week: 'calendar.agenda.previousWeek',
        month: 'calendar.agenda.previousMonth',
      })[this.viewMode()],
  );

  protected readonly nextLabelKey = computed(
    () =>
      ({
        day: 'calendar.agenda.nextDay',
        workweek: 'calendar.agenda.nextWeek',
        week: 'calendar.agenda.nextWeek',
        month: 'calendar.agenda.nextMonth',
      })[this.viewMode()],
  );

  // The fetched date range. Compared by value so relabelling days() (a language switch) doesn't
  // refetch the same range.
  private readonly range = computed(
    () => {
      const [first, last] = firstAndLast(this.days());
      return { from: first.date, to: last.date };
    },
    { equal: (a, b) => a.from === b.from && a.to === b.to },
  );

  protected readonly week = resource({
    params: () => this.range(),
    loader: ({ params }) => this.loadWeek(params.from, params.to),
  });

  // What the agenda renders: the last range that loaded, kept through a later load or a failed one
  // (so the create form doesn't vanish while navigating), and patched locally after a task toggle
  // or a delete.
  private readonly shown = linkedSignal<LoadedWeek | undefined, LoadedWeek>({
    source: () => (this.week.hasValue() ? this.week.value() : undefined),
    computation: (loaded, previous) => loaded ?? previous?.value ?? NOTHING_LOADED,
  });

  protected readonly myCalendars = computed(() => this.shown().myCalendars);
  protected readonly eligibleCalendars = computed<CalendarSummary[]>(() =>
    this.myCalendars().filter((calendar) => CONTRIBUTE_ROLES.includes(calendar.role)),
  );

  protected readonly occurrences = computed(() => this.shown().occurrences);
  protected readonly hiddenCalendarIds = signal<Set<string>>(new Set());
  // Keyed by occurrenceKey; its error shows above the agenda list.
  protected readonly savingTask = createAction<string>();
  protected readonly confirmingDeleteItemId = signal<string | null>(null);
  // Keyed by itemId; its error shows above the agenda list.
  protected readonly deleting = createAction<string>();
  // Skipping and restoring one day of a repeating item (docs/backend/analysis/skip-occurrences.md).
  // Keyed by skipKeyFor (item and day); its error shows above the agenda list.
  protected readonly confirmingSkipKey = signal<string | null>(null);
  protected readonly skipping = createAction<string>();

  protected readonly editingItemId = signal<string | null>(null);
  // Stryker disable StringLiteral,BooleanLiteral: never reaches an output: saveEditItem only uses it for the kind startEditItem set it for
  protected readonly editTitle = signal('');
  protected readonly editIcon = signal('');
  protected readonly editColor = signal('');
  protected readonly editStartDate = signal('');
  protected readonly editStartTime = signal('');
  protected readonly editEndDate = signal('');
  protected readonly editEndTime = signal('');
  protected readonly editDueDate = signal('');
  protected readonly editDueTime = signal('');
  protected readonly editIsAllDay = signal(false);
  // Stryker restore StringLiteral,BooleanLiteral
  protected readonly editAlarms = signal<number[]>([]);
  protected readonly editingKind = signal<CalendarItemKind>(EVENT_KIND);
  protected readonly savingEdit = createAction<string>();

  protected readonly canSubmitEdit = computed(() => {
    if (!this.editTitle().trim() || !this.editColor().trim()) {
      return false;
    }

    return this.editingKind() === EVENT_KIND
      ? this.editStartDate().trim() !== '' && this.editEndDate().trim() !== ''
      : this.editDueDate().trim() !== '';
  });

  protected readonly occurrencesByDate = computed(() => {
    const hidden = this.hiddenCalendarIds();
    const byDate: Record<string, CalendarOccurrence[]> = {};

    for (const occurrence of this.occurrences()) {
      if (hidden.has(occurrence.calendarId)) {
        continue;
      }

      const date = toIsoDateInTimeZone(instantFor(occurrence), this.users.timeZoneId());
      const occurrencesForDate = (byDate[date] ??= []);
      occurrencesForDate.push(occurrence);
    }

    for (const dayOccurrences of Object.values(byDate)) {
      dayOccurrences.sort(compareOccurrences);
    }

    return byDate;
  });

  // The month grid is an overview of what happens, so a skipped day doesn't count there; the day
  // and week lists keep skipped rows so they can be restored.
  protected readonly happeningByDate = computed(() => {
    const happening: Record<string, CalendarOccurrence[]> = {};

    for (const [date, dayOccurrences] of Object.entries(this.occurrencesByDate())) {
      happening[date] = dayOccurrences.filter((occurrence) => !occurrence.isSkipped);
    }

    return happening;
  });

  // Checked against the currently displayed `days()`, not every key `occurrencesByDate()` happens
  // to hold -- `occurrences()` can briefly retain items from an out-of-range fetch (e.g. stale data
  // while navigating between weeks), which would otherwise suppress the empty state without any
  // occurrence actually being rendered.
  protected readonly hasAnyVisibleOccurrence = computed(() => {
    const byDate = this.occurrencesByDate();
    return this.days().some((day) => (byDate[day.date] ?? []).length > 0);
  });

  // Assignee names for the agenda rows, keyed by userId and merged across every calendar the
  // guardian can contribute to (listAssignableMembers is only allowed for those).
  private readonly memberNamesById = signal<Record<string, string>>({});

  // The create page opens on the view and date the guardian is looking at.
  protected readonly newItemQueryParams = computed(() =>
    calendarViewParams(this.viewMode(), this.anchorDate()),
  );

  constructor() {
    effect(() => {
      // Mirrors the view and period into the URL so the create page can return to them and the
      // view is bookmarkable. replaceUrl keeps browser Back free of every Next click. Only the two
      // signals are dependencies; the URL read and the navigation are untracked, and the write is
      // skipped when the URL already holds these values, so this cannot loop.
      const view = this.viewMode();
      const date = this.anchorDate();

      untracked(() => {
        const current = this.route.snapshot.queryParamMap;

        if (current.get('view') === view && current.get('date') === date) {
          return;
        }

        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: calendarViewParams(view, date),
          replaceUrl: true,
        });
      });
    });

    effect(() => {
      for (const calendar of this.eligibleCalendars()) {
        void this.loadMemberNames(calendar.id);
      }
    });
  }

  protected setViewMode(mode: ViewMode): void {
    this.clearListErrors();
    this.viewMode.set(mode);
  }

  protected viewModeLabelKey(mode: ViewMode): string {
    return {
      day: 'calendar.agenda.view.day',
      workweek: 'calendar.agenda.view.workweek',
      week: 'calendar.agenda.view.week',
      month: 'calendar.agenda.view.month',
    }[mode];
  }

  protected goToToday(): void {
    this.clearListErrors();
    this.anchorDate.set(todayIsoDate());
  }

  protected previousPeriod(): void {
    this.shiftPeriod(-1);
  }

  protected nextPeriod(): void {
    this.shiftPeriod(1);
  }

  private shiftPeriod(direction: 1 | -1): void {
    this.clearListErrors();

    switch (this.viewMode()) {
      case 'day':
        this.anchorDate.set(addDaysIso(this.anchorDate(), direction));
        return;
      // Stryker disable next-line ConditionalExpression: without its body this case falls through to 'week', which also shifts by DAYS_AHEAD (7) days
      case 'workweek':
        this.anchorDate.set(addDaysIso(this.anchorDate(), direction * 7));
        return;
      case 'week':
        // Unchanged from the screen's original single view -- shifts the rolling window by
        // exactly DAYS_AHEAD, same as the original shiftWeek(±DAYS_AHEAD).
        this.anchorDate.set(addDaysIso(this.anchorDate(), direction * DAYS_AHEAD));
        return;
      case 'month':
        this.anchorDate.set(shiftMonthIso(this.anchorDate(), direction));
        return;
    }
  }

  protected occurrencesFor(date: string): CalendarOccurrence[] {
    return this.occurrencesByDate()[date] ?? [];
  }

  // Folds a day's occurrences into agenda rows -- a template-scheduled task's subtask occurrences
  // (sharing an itemId, each with a routine) render as one bracketed TaskRun block instead of one row
  // each; every other occurrence is unaffected. See core/task-run.ts.
  protected groupedOccurrencesFor(date: string): AgendaEntry[] {
    return groupTaskRuns(this.occurrencesFor(date));
  }

  protected isRun(entry: AgendaEntry): entry is TaskRun {
    return isTaskRun(entry);
  }

  // Compound key distinguishing sibling subtask occurrences of the same template-scheduled run
  // (same itemId, different subtaskId) -- see core/task-run.ts's occurrenceKey for why itemId
  // alone is no longer sufficient once a run can produce more than one occurrence per item.
  protected keyFor(occurrence: CalendarOccurrence): string {
    return occurrenceKey(occurrence);
  }

  // Month view is overview/navigation only (see the "Rendering" section in docs/frontend/analysis/
  // guardian-full-calendar-views.md) -- picking a day there always drills into Day view for it.
  protected onMonthDaySelected(date: string): void {
    this.clearListErrors();
    this.anchorDate.set(date);
    this.viewMode.set('day');
  }

  // What a blank icon input resolves to -- shown as its placeholder so leaving it empty visibly
  // means "use the calendar's icon". Falls back to the backend's own default (Calendar.DefaultIcon)
  // for the brief window before myCalendars() has loaded.
  protected calendarIconFor(calendarId: string): string {
    return this.myCalendars().find((calendar) => calendar.id === calendarId)?.icon ?? '📅';
  }

  // Best-effort: resolves an assignee's name for display in the agenda list. Falls back to null
  // (rendered as nothing) for an occurrence whose calendar the guardian can only view, since
  // listAssignableMembers -- and so this name -- is only fetched for calendars they contribute to.
  protected assigneeNameFor(userId: string | null): string | null {
    return userId ? (this.memberNamesById()[userId] ?? null) : null;
  }

  private async loadMemberNames(calendarId: string): Promise<void> {
    try {
      const members = await this.calendars.listAssignableMembers(calendarId);
      this.memberNamesById.update((current) => ({
        ...current,
        ...Object.fromEntries(
          members.map((member) => [
            member.userId,
            `${member.givenName} ${member.familyName}`.trim(),
          ]),
        ),
      }));
    } catch {
      // Names are best-effort: a failed load just leaves those assignees unlabelled.
    }
  }

  protected isCalendarHidden(calendarId: string): boolean {
    return this.hiddenCalendarIds().has(calendarId);
  }

  protected toggleCalendarVisibility(calendarId: string): void {
    this.hiddenCalendarIds.update((hidden) => {
      const next = new Set(hidden);

      if (next.has(calendarId)) {
        next.delete(calendarId);
      } else {
        next.add(calendarId);
      }

      return next;
    });
  }

  // Mirrors the backend's SetTaskCompletionHandler rejection of future OccurrenceDates -- this is
  // just the UI affordance so a guardian never sees an actionable checkbox for a day that hasn't
  // arrived yet, not the source of truth.
  protected canCompleteTask(occurrence: CalendarOccurrence): boolean {
    return toIsoDateInTimeZone(instantFor(occurrence), this.users.timeZoneId()) <= todayIsoDate();
  }

  protected async toggleTaskCompletion(occurrence: CalendarOccurrence): Promise<void> {
    const isCompleted = !occurrence.isCompleted;

    if (isCompleted && !this.canCompleteTask(occurrence)) {
      return;
    }

    const date = toIsoDateInTimeZone(instantFor(occurrence), this.users.timeZoneId());
    const key = occurrenceKey(occurrence);
    const range = this.range();

    await this.savingTask.run(
      key,
      async () => {
        await this.calendars.setTaskCompletion(
          occurrence.calendarId,
          occurrence.itemId,
          date,
          isCompleted,
          occurrence.routine?.subtaskId ?? null,
        );
        this.patchOccurrences(range, (occurrences) =>
          occurrences.map((existing) =>
            occurrenceKey(existing) === key ? { ...existing, isCompleted } : existing,
          ),
        );
      },
      'calendar.agenda.taskUpdateError',
    );
  }

  protected requestDeleteItem(itemId: string): void {
    this.clearListErrors();
    this.editingItemId.set(null);
    this.confirmingSkipKey.set(null);
    this.confirmingDeleteItemId.set(itemId);
  }

  // One day of one item: a single occurrence, or a template-scheduled task's whole run that day.
  protected skipKeyFor(itemId: string, date: string): string {
    return `${itemId}|${date}`;
  }

  protected requestSkip(itemId: string, date: string): void {
    this.clearListErrors();
    this.editingItemId.set(null);
    this.confirmingDeleteItemId.set(null);
    this.confirmingSkipKey.set(this.skipKeyFor(itemId, date));
  }

  protected cancelSkip(): void {
    this.confirmingSkipKey.set(null);
  }

  // `date` is the agenda day the row is shown under -- the same day a completion toggle sends.
  protected async setSkipped(
    entry: Pick<CalendarOccurrence, 'itemId' | 'calendarId'>,
    date: string,
    isSkipped: boolean,
  ): Promise<void> {
    this.clearListErrors();
    const key = this.skipKeyFor(entry.itemId, date);
    const range = this.range();
    const timeZoneId = this.users.timeZoneId();

    await this.skipping.run(
      key,
      async () => {
        await this.calendars.setOccurrenceSkip(entry.calendarId, entry.itemId, date, isSkipped);
        this.confirmingSkipKey.set(null);
        this.patchOccurrences(range, (occurrences) =>
          occurrences.map((existing) =>
            existing.itemId === entry.itemId &&
            toIsoDateInTimeZone(instantFor(existing), timeZoneId) === date
              ? { ...existing, isSkipped }
              : existing,
          ),
        );
      },
      isSkipped ? 'calendar.agenda.skip.error' : 'calendar.agenda.skip.restoreError',
    );
  }

  protected cancelDeleteItem(): void {
    this.confirmingDeleteItemId.set(null);
  }

  // Accepts anything carrying itemId/calendarId -- both a single CalendarOccurrence and a
  // TaskRun (the grouped view of a template-scheduled item's subtask occurrences) qualify, since
  // deleting always targets the whole scheduled item, never an individual subtask.
  protected async confirmDeleteItem(
    occurrence: Pick<CalendarOccurrence, 'itemId' | 'calendarId'>,
  ): Promise<void> {
    this.clearListErrors();
    const range = this.range();

    await this.deleting.run(
      occurrence.itemId,
      async () => {
        await this.calendars.deleteItem(occurrence.calendarId, occurrence.itemId);
        this.confirmingDeleteItemId.set(null);
        this.patchOccurrences(range, (occurrences) =>
          occurrences.filter((existing) => existing.itemId !== occurrence.itemId),
        );
      },
      'calendar.agenda.delete.error',
    );
  }

  protected startEditItem(occurrence: CalendarOccurrence): void {
    this.clearListErrors();
    this.confirmingDeleteItemId.set(null);
    this.confirmingSkipKey.set(null);
    this.savingEdit.clearError();
    this.editingItemId.set(occurrence.itemId);
    this.editingKind.set(occurrence.kind);
    this.editTitle.set(occurrence.title);
    this.editIcon.set(occurrence.iconOverride ?? '');
    this.editColor.set(occurrence.color);
    this.editIsAllDay.set(occurrence.isAllDay);
    this.editAlarms.set([...occurrence.alarms]);

    const timeZoneId = this.users.timeZoneId();

    const { timing } = occurrence;

    if (timing.kind === 0) {
      const startsAt = new Date(timing.startsAt);
      this.editStartDate.set(toIsoDateInTimeZone(startsAt, timeZoneId));
      this.editStartTime.set(toTimeInTimeZone(startsAt, timeZoneId));

      const endsAt = new Date(timing.endsAt);
      const endDate = toIsoDateInTimeZone(endsAt, timeZoneId);
      // Stored EndsAt is exclusive for an all-day event -- show the last inclusive day instead.
      this.editEndDate.set(occurrence.isAllDay ? addDaysIso(endDate, -1) : endDate);
      this.editEndTime.set(toTimeInTimeZone(endsAt, timeZoneId));
    } else {
      const dueAt = new Date(timing.dueAt);
      this.editDueDate.set(toIsoDateInTimeZone(dueAt, timeZoneId));
      this.editDueTime.set(toTimeInTimeZone(dueAt, timeZoneId));
    }
  }

  // Moving the start moves the end by the same amount, so the event keeps its length and can't
  // end before it starts. The end fields themselves still change only the end.
  protected setEditStart(date: string, time: string): void {
    const end = shiftRangeEnd(
      { date: this.editStartDate(), time: this.editStartTime() },
      { date, time },
      { date: this.editEndDate(), time: this.editEndTime() },
    );
    this.editStartDate.set(date);
    this.editStartTime.set(time);
    this.editEndDate.set(end.date);
    this.editEndTime.set(end.time);
  }

  // The alarm presets differ between timed and all-day items, so flipping the toggle drops any
  // selected alarm that isn't a preset of the new mode (calendar-item-alarms.md, Question 6).
  protected setEditIsAllDay(isAllDay: boolean): void {
    this.editIsAllDay.set(isAllDay);
    this.editAlarms.update((alarms) => keepAlarmPresets(alarms, isAllDay));
  }

  // A routine's alarms sit on its first subtask only (the feed alerts once per run).
  protected hasAlarms(entry: AgendaEntry): boolean {
    const occurrences = isTaskRun(entry) ? entry.subtasks : [entry];
    return occurrences.some((occurrence) => occurrence.alarms.length > 0);
  }

  protected cancelEditItem(): void {
    this.editingItemId.set(null);
  }

  // A recurring item's schedule is anchored on the item itself (see StartsAt.cs), not per
  // occurrence -- rescheduling here shifts the whole series, matching RescheduleItemHandler.
  protected async saveEditItem(occurrence: CalendarOccurrence): Promise<void> {
    if (!this.canSubmitEdit()) {
      return;
    }

    const kind = this.editingKind();
    const title = this.editTitle().trim();
    const icon = this.editIcon().trim();
    const color = this.editColor().trim();
    const isAllDay = this.editIsAllDay();
    const alarms = this.editAlarms();

    // The end date shown/entered is inclusive for an all-day event -- store it exclusive.
    const startTime = isAllDay ? '00:00' : this.editStartTime();
    const endTime = isAllDay ? '00:00' : this.editEndTime();
    const endDate = isAllDay ? addDaysIso(this.editEndDate(), 1) : this.editEndDate();
    const dueTime = isAllDay ? '00:00' : this.editDueTime();

    await this.savingEdit.run(
      occurrence.itemId,
      async () => {
        await this.calendars.updateItemDetails(occurrence.calendarId, occurrence.itemId, {
          title,
          icon: icon || null,
          color,
        });
        await this.calendars.rescheduleItem(occurrence.calendarId, occurrence.itemId, {
          schedule:
            kind === EVENT_KIND
              ? {
                  kind: 0,
                  startsAt: toDatePart(this.editStartDate(), startTime),
                  endsAt: toDatePart(endDate, endTime),
                  isAllDay,
                }
              : { kind: 1, dueDate: toDatePart(this.editDueDate(), dueTime), isAllDay },
        });
        // Only when the selection changed, so an untouched edit appends no alarm event.
        if (!sameAlarms(alarms, occurrence.alarms)) {
          await this.calendars.updateItemAlarms(occurrence.calendarId, occurrence.itemId, {
            alarms,
          });
        }

        this.editingItemId.set(null);
        this.reloadWeek();
      },
      'calendar.agenda.edit.error',
    );
  }

  // A fresh load also replaces whatever the last task toggle or delete reported.
  private clearListErrors(): void {
    this.savingTask.clearError();
    this.deleting.clearError();
    this.skipping.clearError();
  }

  // Applies a mutation's result to the shown occurrences, unless the visible range changed while
  // the request ran -- that range's own load then supplies fresh data instead. `range` keeps its
  // identity while the dates are unchanged (its equal function), so identity is the check.
  private patchOccurrences(
    range: ReturnType<typeof this.range>,
    patch: (occurrences: CalendarOccurrence[]) => CalendarOccurrence[],
  ): void {
    if (this.range() !== range) {
      return;
    }

    this.shown.update((current) => ({ ...current, occurrences: patch(current.occurrences) }));
  }

  private reloadWeek(): void {
    this.clearListErrors();
    this.week.reload();
  }

  private async loadWeek(from: string, to: string): Promise<LoadedWeek> {
    const [myCalendars, occurrences] = await Promise.all([
      this.calendars.listMyCalendars(),
      // Skipped occurrences too, shown muted with a Restore action.
      this.calendars.listOccurrencesInRange(from, to, true),
    ]);

    return { myCalendars, occurrences };
  }
}
