import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Language } from '../../core/i18n/language';
import { TranslationService } from '../../core/i18n/translation.service';
import type { OverviewDay } from '../../core/visit-summary-stats';
import type { VisitSummaryReport as Report } from '../../core/visit-summaries.service';
import { VisitSummaryReport } from './visit-summary-report';

function report(overrides: Partial<Report> = {}): Report {
  return {
    childGivenName: 'Emil',
    childFamilyName: 'Holm',
    title: 'Follow-up with Dr. Lund',
    visitDate: '2026-03-12',
    from: '2026-03-02',
    to: '2026-03-08',
    note: 'Afternoons are harder.',
    preparedBy: 'Sara Holm',
    sleep: {
      sleepHygieneNotes: 'No screens after 19:00',
      entries: [
        {
          date: '2026-03-02',
          isWeekend: false,
          routineStartTime: null,
          ritualStartTime: null,
          ritualEndTime: null,
          bedTime: '20:00:00',
          fellAsleepTime: '20:40:00',
          nightWakeUps: [{ startTime: '03:00:00', durationMinutes: 10 }],
          morningWakeTime: '06:30:00',
          isTired: true,
          naps: [],
          totalSleepMinutes: 545,
          remarks: '',
          loggedBy: 'guardian-1',
        },
      ],
    },
    medicine: {
      schedules: [
        {
          id: 'm1',
          childId: 'child-1',
          name: 'Concerta',
          dosage: '18 mg',
          icon: '💊',
          color: '#3b82f6',
          times: ['07:15:00'],
          startDate: '2026-02-01',
          endDate: null,
          isStopped: true,
          isExcludedFromEffects: false,
          createdBy: 'guardian-1',
          lastModifiedBy: 'guardian-1',
        },
      ],
      doses: [
        {
          medicineId: 'm1',
          name: 'Concerta',
          dosage: '18 mg',
          icon: '💊',
          color: '#3b82f6',
          date: '2026-03-02',
          time: '07:15:00',
          status: 'Taken',
        },
        {
          medicineId: 'm1',
          name: 'Concerta',
          dosage: '18 mg',
          icon: '💊',
          color: '#3b82f6',
          date: '2026-03-03',
          time: '07:15:00',
          status: 'Skipped',
        },
      ],
      effectNotes: [
        {
          date: '2026-03-02',
          effects: [{ area: 'Focus', level: 'Good' }],
          sideEffects: [],
          woreOffAt: null,
          note: '',
          regimen: [
            {
              medicineId: 'm1',
              name: 'Concerta',
              dosage: '18 mg',
              doses: [],
              isExcludedFromEffects: false,
            },
          ],
          loggedBy: 'guardian-1',
        },
      ],
      excludedMedicineCount: 0,
    },
    feelings: {
      from: '2026-03-02',
      to: '2026-03-08',
      promptTimes: [],
      displayMode: 'FacesAndWords',
      checkIns: [
        {
          id: 'c1',
          zone: 'Red',
          tags: ['Overwhelmed'],
          note: 'Meltdown after the bus',
          date: '2026-03-02',
          time: '16:10:00',
          loggedBy: 'guardian-1',
          isSelfReport: false,
          recordedAt: '2026-03-02T16:10:00Z',
        },
      ],
    },
    ...overrides,
  };
}

type SleepEntry = NonNullable<Report['sleep']>['entries'][number];
type Dose = NonNullable<Report['medicine']>['doses'][number];
type Schedule = NonNullable<Report['medicine']>['schedules'][number];
type CheckIn = NonNullable<Report['feelings']>['checkIns'][number];

function sleepEntry(
  date: string,
  totalSleepMinutes: number | null,
  overrides: Partial<SleepEntry> = {},
): SleepEntry {
  return { ...report().sleep!.entries[0], date, totalSleepMinutes, ...overrides };
}

function sleepOf(entries: SleepEntry[]): Report['sleep'] {
  return { sleepHygieneNotes: '', entries };
}

function dose(date: string, status: Dose['status'], medicineId = 'm1'): Dose {
  return { ...report().medicine!.doses[0], medicineId, date, status };
}

function schedule(id: string, overrides: Partial<Schedule> = {}): Schedule {
  return { ...report().medicine!.schedules[0], id, name: `Medicine ${id}`, ...overrides };
}

function medicineOf(schedules: Schedule[], doses: Dose[]): Report['medicine'] {
  return { schedules, doses, effectNotes: [], excludedMedicineCount: 0 };
}

function checkIn(
  id: string,
  zone: CheckIn['zone'],
  time: string,
  overrides: Partial<CheckIn> = {},
): CheckIn {
  return { ...report().feelings!.checkIns[0], id, zone, time, ...overrides };
}

function feelingsOf(checkIns: CheckIn[]): Report['feelings'] {
  return { ...report().feelings!, checkIns };
}

const SHORT = 'bg-indigo-200 text-indigo-950 dark:bg-indigo-900 dark:text-indigo-100';
const MIDDLE = 'bg-indigo-300 text-indigo-950 dark:bg-indigo-700 dark:text-indigo-50';
const LONG = 'bg-indigo-500 text-white dark:bg-indigo-500 dark:text-white';
const NO_SLEEP = 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
const ALL_TAKEN = 'bg-slate-700 text-white dark:bg-slate-300 dark:text-slate-900';
const DOSE_MISSED =
  'bg-amber-100 text-amber-950 ring-1 ring-amber-400 dark:bg-amber-500/20 dark:text-amber-100';

// The classes every day box carries whatever its colour; the rest come from [class].
const STATIC_BOX_CLASSES = ['mt-1', 'rounded', 'px-1', 'text-center', 'font-semibold'];

const words = (classes: string) => classes.split(' ').sort();
const flat = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

// The overview's day cells, in reading order.
const cells = (el: HTMLElement) => [
  ...el.querySelectorAll<HTMLElement>('section[aria-labelledby="visit-summary-overview"] tbody td'),
];

// A day box, found by its screen-reader label (`Sleep:` / `Doses:`), not by its position.
function box(cell: HTMLElement, label: string): HTMLElement {
  const found = [...cell.querySelectorAll<HTMLElement>('div.mt-1')].find((d) =>
    flat(d.querySelector('.sr-only')?.textContent).startsWith(label),
  );
  expect(found, `a "${label}" box`).toBeDefined();
  return found!;
}

// What [class] bound on top of the static classes, sorted, so the order does not matter.
const boundClasses = (el: HTMLElement) =>
  [...el.classList].filter((c) => !STATIC_BOX_CLASSES.includes(c)).sort();

// The text of a box after its screen-reader label.
const boxText = (el: HTMLElement) => flat(el.textContent);

// The card that is headed by `term` in the sleep section: the <dd>s that follow its <dt>.
function card(el: HTMLElement, term: string): string[] {
  const dt = [...el.querySelectorAll('dt')].find((t) => flat(t.textContent) === term);
  expect(dt, `a "${term}" card`).toBeDefined();
  const dds: string[] = [];

  for (let n = dt!.nextElementSibling; n?.tagName === 'DD'; n = n.nextElementSibling) {
    dds.push(flat(n.textContent));
  }

  return dds;
}

interface ProtectedApi {
  perNight(count: number, nights: number): string;
  doseClass(day: OverviewDay): string;
}

describe('VisitSummaryReport', () => {
  beforeEach(() => {
    // The component reads "today" once, when it is built: freeze it before createComponent. 2027
    // differs from the report's 2026, so the printed-on date is provably built from today.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 15, 10));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function mount(value: Report, language: Language = 'en') {
    await TestBed.configureTestingModule({ imports: [VisitSummaryReport] }).compileComponents();
    await TestBed.inject(TranslationService).setLanguage(language);
    const fixture = TestBed.createComponent(VisitSummaryReport);
    fixture.componentRef.setInput('report', value);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  async function setup(value: Report) {
    return (await mount(value)).el;
  }

  it('shows the header, the guardian’s note and every chosen section', async () => {
    const compiled = await setup(report());
    const text = compiled.textContent ?? '';

    expect(compiled.querySelector('h1')?.textContent).toContain(
      'Emil Holm: Follow-up with Dr. Lund',
    );
    expect(text).toContain('7 days');
    expect(text).toContain('Sara Holm');
    expect(text).toContain('Afternoons are harder.');
    expect([...compiled.querySelectorAll('h2')].map((h) => h.textContent?.trim())).toEqual([
      'Questions and notes from home',
      'Overview',
      'Medicine',
      'Sleep',
      'Feelings',
    ]);
  });

  it('writes the medicine counts out and marks a stopped medicine', async () => {
    const compiled = await setup(report());
    // The first table is the overview.
    const medicineTable = [...compiled.querySelectorAll('table')][1];

    expect(medicineTable.textContent).toContain('Concerta');
    expect(medicineTable.textContent).toContain('Stopped');
    expect(medicineTable.textContent).toContain('1 of 2');
    expect(medicineTable.textContent).toContain('07:15');
    expect(compiled.textContent).toContain('By dose period');
    expect(compiled.textContent).not.toContain('The last 3 months');
  });

  it('says how many medicines the guardian left out, without naming them', async () => {
    const base = report();
    const withCount = (count: number) =>
      report({ medicine: { ...base.medicine!, excludedMedicineCount: count } });

    expect((await setup(base)).textContent).not.toContain('out of this summary');
    TestBed.resetTestingModule();
    expect((await setup(withCount(1))).textContent).toContain(
      'The guardian left 1 medicine out of this summary.',
    );
    TestBed.resetTestingModule();
    expect((await setup(withCount(2))).textContent).toContain(
      'The guardian left 2 medicines out of this summary.',
    );
  });

  it('summarises sleep and feelings', async () => {
    const compiled = await setup(report());
    const text = compiled.textContent ?? '';

    expect(text).toContain('1 of 7 nights logged');
    expect(text).toContain('9 h 05 min');
    expect(text).toContain('40 min');
    expect(text).toContain('No screens after 19:00');
    expect(text).toContain('1 check-ins · 0 by the child, 1 by an adult');
    expect(text).toContain('Overwhelmed');
    // Each part of the day writes its zone counts out, not only as coloured widths.
    expect(text).toContain('Too much 1');
    expect(text).toContain('Meltdown after the bus');
  });

  it('leaves out sections that are null and the note when empty', async () => {
    const compiled = await setup(report({ note: '', medicine: null, feelings: null }));

    expect([...compiled.querySelectorAll('h2')].map((h) => h.textContent?.trim())).toEqual([
      'Overview',
      'Sleep',
    ]);
  });

  it('says so when a chosen section has no data', async () => {
    const compiled = await setup(
      report({
        sleep: { sleepHygieneNotes: '', entries: [] },
        medicine: { schedules: [], doses: [], effectNotes: [], excludedMedicineCount: 0 },
        feelings: {
          from: '2026-03-02',
          to: '2026-03-08',
          promptTimes: [],
          displayMode: 'FacesAndWords',
          checkIns: [],
        },
      }),
    );
    const text = compiled.textContent ?? '';

    expect(text).toContain('No medicine in this period.');
    expect(text).toContain('No nights logged in this period.');
    expect(text).toContain('No check-ins in this period.');
  });

  describe('the overview', () => {
    const week = (overrides: Partial<Report>) => report({ sleep: sleepOf([]), ...overrides });

    it('shades a night darker at 8 h, and again at 9 h 30 min', async () => {
      const { el } = await mount(
        week({
          sleep: sleepOf([
            sleepEntry('2026-03-02', 479),
            sleepEntry('2026-03-03', 480),
            sleepEntry('2026-03-04', 569),
            sleepEntry('2026-03-05', 570),
          ]),
        }),
      );
      const sleepBoxes = cells(el)
        .slice(0, 4)
        .map((c) => box(c, 'Sleep:'));

      expect(sleepBoxes.map(boundClasses)).toEqual([SHORT, MIDDLE, MIDDLE, LONG].map(words));
      expect(sleepBoxes.map(boxText)).toEqual([
        'Sleep: 8.0h',
        'Sleep: 8.0h',
        'Sleep: 9.5h',
        'Sleep: 9.5h',
      ]);
    });

    it('greys a day with no night, or a night without a total', async () => {
      const { el } = await mount(
        week({ sleep: sleepOf([sleepEntry('2026-03-07', null, { isWeekend: true })]) }),
      );
      const [noEntry, noTotal] = [cells(el)[4], cells(el)[5]].map((c) => box(c, 'Sleep:'));

      expect(boundClasses(noEntry)).toEqual(words(NO_SLEEP));
      expect(boundClasses(noTotal)).toEqual(words(NO_SLEEP));
      expect(boxText(noEntry)).toBe('Sleep: –');
      expect(boxText(noTotal)).toBe('Sleep: –');
    });

    it('writes the weekday headers in English', async () => {
      const { el } = await mount(report());
      const headers = [
        ...el.querySelectorAll('section[aria-labelledby="visit-summary-overview"] thead th'),
      ];

      expect(headers.map((h) => flat(h.textContent))).toEqual([
        'Mon',
        'Tue',
        'Wed',
        'Thu',
        'Fri',
        'Sat',
        'Sun',
      ]);
    });

    it('writes the weekday headers in the chosen language, Monday first', async () => {
      const { el } = await mount(report(), 'da');
      const headers = [
        ...el.querySelectorAll('section[aria-labelledby="visit-summary-overview"] thead th'),
      ].map((h) => flat(h.textContent));

      expect(headers).toHaveLength(7);
      expect(headers[0].startsWith('man')).toBe(true);
      expect(headers[6].startsWith('søn')).toBe(true);
      expect(headers).not.toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    });

    it('lays the period out as whole weeks, padding the first and the last', async () => {
      const { el } = await mount(
        report({
          from: '2026-03-04',
          to: '2026-03-10',
          sleep: sleepOf([sleepEntry('2026-03-04', 500)]),
          medicine: medicineOf([schedule('m1')], [dose('2026-03-04', 'Taken')]),
        }),
      );
      const all = cells(el);
      const padding = all.filter((c) => c.getAttribute('aria-hidden') === 'true');

      expect(
        el.querySelectorAll('section[aria-labelledby="visit-summary-overview"] tbody tr'),
      ).toHaveLength(2);
      expect(all).toHaveLength(14);
      expect(padding).toHaveLength(7);
      expect(all.indexOf(all.find((c) => c.getAttribute('aria-hidden') === null)!)).toBe(2);
      expect(padding.every((c) => c.querySelector('div.mt-1') === null)).toBe(true);
      expect(boxText(box(all[2], 'Sleep:'))).toBe('Sleep: 8.3h');
      expect(boxText(box(all[2], 'Doses:'))).toBe('Doses: 1/1');
    });

    it('lists the four feelings zones, in order, when feelings are chosen', async () => {
      const { el } = await mount(report({ medicine: null }));
      const legend = el.querySelectorAll(
        'section[aria-labelledby="visit-summary-overview"] > ul > li',
      );

      expect([...legend].map((li) => flat(li.textContent))).toEqual([
        'Ready',
        'Slow',
        'Wound up',
        'Too much',
      ]);
    });

    it('prints the year on the period, the visit and the footer, but not on a day', async () => {
      const { el } = await mount(report());
      const text = flat(el.textContent);
      const dd = (term: string) => {
        const dt = [...el.querySelectorAll('dt')].find((t) => flat(t.textContent) === term);
        return flat(dt?.nextElementSibling?.textContent);
      };

      expect(dd('Period')).toMatch(/2026.*2026/);
      expect(dd('Period')).toContain('Mar');
      expect(dd('Visit')).toContain('2026');
      expect(dd('Visit')).toContain('Mar');
      expect(dd('Visit')).not.toContain('2027');
      expect(text).toMatch(/Printed [^.]*Jan[^.]*2027/);
    });

    it('labels a day with the month and the day, without the year', async () => {
      const { el } = await mount(report());
      const labels = cells(el).map((c) => flat(c.querySelector('span')?.textContent));

      expect(labels).toHaveLength(7);

      for (const [i, label] of labels.entries()) {
        expect(label).toContain('Mar');
        expect(label).toContain(String(2 + i));
        expect(label).not.toMatch(/\d{4}/);
      }
    });

    it('colours a day’s doses by whether all were taken', async () => {
      const { el } = await mount(report());
      const [taken, missed] = [cells(el)[0], cells(el)[1]].map((c) => box(c, 'Doses:'));

      expect(boundClasses(taken)).toEqual(words(ALL_TAKEN));
      expect(boxText(taken)).toBe('Doses: 1/1');
      expect(boundClasses(missed)).toEqual(words(DOSE_MISSED));
      expect(boxText(missed)).toBe('Doses: 0/1');
    });

    it('treats a day with no dose data as a missed dose', async () => {
      const { fixture } = await mount(report());
      // Not reachable through the template, which draws a dose box only for a day with doses:
      // call the protected method directly so the null guard stays pinned.
      const api = fixture.componentInstance as unknown as ProtectedApi;
      const day: OverviewDay = {
        date: '2026-03-04',
        inPeriod: true,
        sleepMinutes: null,
        doses: null,
        zones: [],
        doseChange: false,
      };

      expect(api.doseClass(day)).toBe(DOSE_MISSED);
    });
  });

  describe('the sleep section', () => {
    it('writes a dash when no night has a total', async () => {
      const { el } = await mount(report({ sleep: sleepOf([sleepEntry('2026-03-02', null)]) }));

      expect(card(el, 'Total sleep')).toEqual(['–', 'School nights – · weekends –']);
    });

    it('divides the wake-ups by the nights logged', async () => {
      const wake = { startTime: '03:00:00', durationMinutes: 10 };
      const { el } = await mount(
        report({
          sleep: sleepOf([
            sleepEntry('2026-03-02', 500, { nightWakeUps: [wake, wake] }),
            sleepEntry('2026-03-03', 500, { nightWakeUps: [wake] }),
          ]),
        }),
      );

      expect(card(el, 'Night wake-ups')).toEqual(['1.5', '1.5 per night, 3 in total']);
    });

    it('says 0 per night when there are no nights to divide by', async () => {
      const { fixture } = await mount(report());
      // The template only calls perNight when at least one night is logged, so the zero-nights
      // branch is reachable only by calling the protected method directly.
      const api = fixture.componentInstance as unknown as ProtectedApi;

      expect(api.perNight(0, 0)).toBe('0');
      expect(api.perNight(5, 0)).toBe('0');
      expect(api.perNight(3, 2)).toBe('1.5');
    });
  });

  describe('the medicine section', () => {
    const medicineTable = (el: HTMLElement) => [...el.querySelectorAll('table')][1];

    it('sizes the adherence bar by the share of doses taken', async () => {
      const { el } = await mount(
        report({
          medicine: medicineOf(
            [schedule('m1'), schedule('m2')],
            [
              dose('2026-03-02', 'Taken'),
              dose('2026-03-03', 'Taken'),
              dose('2026-03-04', 'Taken'),
              dose('2026-03-05', 'Skipped'),
            ],
          ),
        }),
      );
      const bars = [...medicineTable(el).querySelectorAll<HTMLElement>('tbody span.block')];

      expect(bars.map((b) => b.style.width)).toEqual(['75%', '0%']);
    });

    it('writes every dose time of a medicine, separated by commas', async () => {
      const { el } = await mount(
        report({
          medicine: medicineOf(
            [schedule('m1', { times: ['07:15:00', '19:45:00'] })],
            [dose('2026-03-02', 'Taken')],
          ),
        }),
      );
      const row = medicineTable(el).querySelector('tbody tr')!;

      expect(flat(row.querySelectorAll('td')[2].textContent)).toBe('07:15, 19:45');
    });
  });

  describe('the feelings section', () => {
    it('sizes each zone’s bar by its share of the part of the day', async () => {
      const { el } = await mount(
        report({
          feelings: feelingsOf([
            checkIn('c1', 'Green', '08:00:00'),
            checkIn('c2', 'Red', '08:30:00'),
            checkIn('c3', 'Red', '09:00:00'),
            checkIn('c4', 'Red', '09:30:00'),
          ]),
        }),
      );
      const morning = el.querySelector(
        'section[aria-labelledby="visit-summary-feelings"] dl > div',
      )!;
      const bars = [...morning.querySelectorAll<HTMLElement>('dd[aria-hidden="true"] > span')];

      expect(bars.map((b) => b.style.width)).toEqual(['25%', '75%']);
      expect(flat(morning.textContent)).toContain('Ready 1');
      expect(flat(morning.textContent)).toContain('Too much 3');
    });
  });
});
