import { convertToParamMap } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  calendarViewParams,
  defaultStartDate,
  parseCalendarView,
  periodBounds,
  VIEW_MODES,
} from './calendar-period';

describe('calendar-period', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 5, 17, 12)); // Wed 2026-06-17
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('parseCalendarView', () => {
    const parse = (params: Record<string, string>) => parseCalendarView(convertToParamMap(params));

    it('falls back to the week view and today for a bare URL', () => {
      expect(parse({})).toEqual({ view: 'week', date: '2026-06-17', handedOver: false });
    });

    it.each(VIEW_MODES)('accepts a valid %s view with a valid date', (view) => {
      expect(parse({ view, date: '2026-03-02' })).toEqual({
        view,
        date: '2026-03-02',
        handedOver: true,
      });
    });

    it('falls back to week for an invalid view but keeps a valid date', () => {
      expect(parse({ view: 'year', date: '2026-03-02' })).toEqual({
        view: 'week',
        date: '2026-03-02',
        handedOver: true,
      });
    });

    it.each(['2026-02-31', '2026-13-01', '2026-2-3', 'tomorrow', '', '2026-03-02x'])(
      'falls back to today for the invalid date %j but keeps a valid view',
      (date) => {
        expect(parse({ view: 'month', date })).toEqual({
          view: 'month',
          date: '2026-06-17',
          handedOver: true,
        });
      },
    );

    it('is not handed over when every value is invalid', () => {
      expect(parse({ view: 'x', date: '2026-02-31' }).handedOver).toBe(false);
    });
  });

  it('calendarViewParams pairs the view with the date', () => {
    expect(calendarViewParams('month', '2026-03-02')).toEqual({
      view: 'month',
      date: '2026-03-02',
    });
  });

  describe('periodBounds', () => {
    it('day is the anchor itself', () => {
      expect(periodBounds('day', '2026-06-17')).toEqual({ from: '2026-06-17', to: '2026-06-17' });
    });

    it('workweek is Monday to Friday of the anchor week', () => {
      expect(periodBounds('workweek', '2026-06-17')).toEqual({
        from: '2026-06-15',
        to: '2026-06-19',
      });
      expect(periodBounds('workweek', '2026-06-21')).toEqual({
        from: '2026-06-15',
        to: '2026-06-19',
      });
    });

    it('week is the rolling seven days from the anchor', () => {
      expect(periodBounds('week', '2026-06-17')).toEqual({ from: '2026-06-17', to: '2026-06-23' });
    });

    it('month is the anchor calendar month, not the padded grid', () => {
      expect(periodBounds('month', '2026-06-17')).toEqual({ from: '2026-06-01', to: '2026-06-30' });
      expect(periodBounds('month', '2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
      expect(periodBounds('month', '2028-02-29')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
      expect(periodBounds('month', '2026-12-31')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    });
  });

  describe('defaultStartDate', () => {
    const today = '2026-06-17';

    it('day always uses the anchor, even when today differs', () => {
      expect(defaultStartDate('day', '2026-07-04', today)).toBe('2026-07-04');
      expect(defaultStartDate('day', today, today)).toBe(today);
    });

    it.each(['workweek', 'week', 'month'] as const)(
      '%s uses today when it is inside the period',
      (view) => {
        expect(defaultStartDate(view, today, today)).toBe(today);
      },
    );

    it('uses the first day of the period when today is outside it', () => {
      expect(defaultStartDate('workweek', '2026-07-01', today)).toBe('2026-06-29');
      expect(defaultStartDate('week', '2026-07-01', today)).toBe('2026-07-01');
      expect(defaultStartDate('month', '2026-07-15', today)).toBe('2026-07-01');
    });

    it('includes both ends of the period', () => {
      expect(defaultStartDate('week', '2026-06-11', '2026-06-17')).toBe('2026-06-17');
      expect(defaultStartDate('week', '2026-06-18', '2026-06-17')).toBe('2026-06-18');
      expect(defaultStartDate('workweek', '2026-06-17', '2026-06-19')).toBe('2026-06-19');
      expect(defaultStartDate('workweek', '2026-06-17', '2026-06-20')).toBe('2026-06-15');
    });

    it('does not pull a trailing grid day of the next month into the default', () => {
      expect(defaultStartDate('month', '2026-05-10', '2026-06-01')).toBe('2026-05-01');
    });
  });
});
