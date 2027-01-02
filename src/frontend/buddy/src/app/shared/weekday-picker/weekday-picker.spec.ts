import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { DayOfWeek } from '../../core/date-utils';
import { WeekdayPicker, weekdayShortKey } from './weekday-picker';

describe('WeekdayPicker', () => {
  async function setup(value: DayOfWeek[] = [], ariaLabel: string | null = 'Days') {
    await TestBed.configureTestingModule({ imports: [WeekdayPicker] }).compileComponents();

    const fixture = TestBed.createComponent(WeekdayPicker);
    const onChange = vi.fn();
    fixture.componentInstance.valueChange.subscribe(onChange);
    fixture.componentRef.setInput('value', value);
    if (ariaLabel !== null) {
      fixture.componentRef.setInput('ariaLabel', ariaLabel);
    }
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(compiled.querySelectorAll<HTMLButtonElement>('button'));
    return { compiled, buttons, onChange };
  }

  it('renders seven day chips, Monday first, inside a labelled group', async () => {
    const { compiled, buttons } = await setup();

    expect(compiled.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Days');
    expect(buttons).toHaveLength(7);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Mon, Monday');
    expect(buttons[6]?.getAttribute('aria-label')).toBe('Sun, Sunday');
  });

  it('shows the short day name on each chip, Monday first', async () => {
    const { buttons } = await setup();

    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ]);
  });

  it('names every chip with the short and the full day name', async () => {
    const { buttons } = await setup();

    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Mon, Monday',
      'Tue, Tuesday',
      'Wed, Wednesday',
      'Thu, Thursday',
      'Fri, Friday',
      'Sat, Saturday',
      'Sun, Sunday',
    ]);
  });

  it('has an empty group label when no ariaLabel is given', async () => {
    const { compiled } = await setup([], null);

    expect(compiled.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('');
  });

  it('marks the selected days as pressed', async () => {
    const { buttons } = await setup(['Tuesday']);

    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
      'false',
      'false',
      'false',
      'false',
    ]);
  });

  it('adds a day in week order when pressed', async () => {
    const { buttons, onChange } = await setup(['Friday']);

    buttons[0]?.click();

    expect(onChange).toHaveBeenCalledWith(['Monday', 'Friday']);
  });

  it('removes a pressed day, down to none (every day)', async () => {
    const { buttons, onChange } = await setup(['Tuesday']);

    buttons[1]?.click();

    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('removes only the pressed day from a larger selection', async () => {
    const { buttons, onChange } = await setup(['Tuesday', 'Friday']);

    buttons[1]?.click();

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(['Friday']);
  });
});

describe('weekdayShortKey', () => {
  const table: [DayOfWeek, string][] = [
    ['Monday', 'calendar.agenda.form.repeat.weekdays.monShort'],
    ['Tuesday', 'calendar.agenda.form.repeat.weekdays.tueShort'],
    ['Wednesday', 'calendar.agenda.form.repeat.weekdays.wedShort'],
    ['Thursday', 'calendar.agenda.form.repeat.weekdays.thuShort'],
    ['Friday', 'calendar.agenda.form.repeat.weekdays.friShort'],
    ['Saturday', 'calendar.agenda.form.repeat.weekdays.satShort'],
    ['Sunday', 'calendar.agenda.form.repeat.weekdays.sunShort'],
  ];

  it.each(table)('looks up the short label key for %s', (day, key) => {
    expect(weekdayShortKey(day)).toBe(key);
  });
});
