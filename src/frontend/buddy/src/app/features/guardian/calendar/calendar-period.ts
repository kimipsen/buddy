import { ParamMap } from '@angular/router';

import {
  addDaysIso,
  parseIsoDate,
  shiftMonthIso,
  startOfMonthIso,
  startOfWeekIso,
  toIsoDate,
  todayIsoDate,
} from '../../../core/date-utils';

export type ViewMode = 'day' | 'workweek' | 'week' | 'month';

export const VIEW_MODES: readonly ViewMode[] = ['day', 'workweek', 'week', 'month'];

export const DAYS_AHEAD = 7;
export const WORKWEEK_DAYS = 5;

const DEFAULT_VIEW: ViewMode = 'week';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface CalendarViewState {
  view: ViewMode;
  date: string;
  // True when the URL carried at least one usable value, false for a bare URL or when every value
  // was rejected (so the caller can tell "opened with no state" from "handed a view and period").
  handedOver: boolean;
}

export interface PeriodBounds {
  from: string;
  to: string;
}

function isViewMode(value: string | null): value is ViewMode {
  return VIEW_MODES.some((mode) => mode === value);
}

// Round trip through Date: `2026-02-31` rolls over to March and no longer matches.
function isValidIsoDate(value: string | null): value is string {
  return value !== null && ISO_DATE.test(value) && toIsoDate(parseIsoDate(value)) === value;
}

// Reads the `view` and `date` query params, falling back to the week view and today for a missing
// or invalid value, each independently.
export function parseCalendarView(params: ParamMap): CalendarViewState {
  const rawView = params.get('view');
  const rawDate = params.get('date');
  const hasView = isViewMode(rawView);
  const hasDate = isValidIsoDate(rawDate);

  return {
    view: hasView ? rawView : DEFAULT_VIEW,
    date: hasDate ? rawDate : todayIsoDate(),
    handedOver: hasView || hasDate,
  };
}

export function calendarViewParams(view: ViewMode, date: string): { view: ViewMode; date: string } {
  return { view, date };
}

// The dates a view covers for an anchor. Week is the rolling window the agenda renders; Month is
// the anchor's calendar month, not the 6-week grid with its leading and trailing days.
export function periodBounds(view: ViewMode, anchor: string): PeriodBounds {
  switch (view) {
    case 'day':
      return { from: anchor, to: anchor };
    case 'workweek': {
      const from = startOfWeekIso(anchor);
      return { from, to: addDaysIso(from, WORKWEEK_DAYS - 1) };
    }
    case 'week':
      return { from: anchor, to: addDaysIso(anchor, DAYS_AHEAD - 1) };
    case 'month': {
      const from = startOfMonthIso(anchor);
      return { from, to: addDaysIso(shiftMonthIso(from, 1), -1) };
    }
  }
}

// The date a new item starts on: the anchor for Day; otherwise today when it falls inside the
// period being viewed, else the period's first day.
export function defaultStartDate(view: ViewMode, anchor: string, today: string): string {
  if (view === 'day') {
    return anchor;
  }

  const { from, to } = periodBounds(view, anchor);

  return today >= from && today <= to ? today : from;
}
