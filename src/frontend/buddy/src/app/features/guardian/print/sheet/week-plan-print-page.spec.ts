import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { encode } from 'uqr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CurrentUser, UsersService } from '../../../../core/users.service';
import { Night } from '../../../../core/night-duty.service';
import { PickupOccurrence } from '../../../../core/pickups.service';
import {
  PrintTemplate,
  PrintTemplatesService,
  emptyRow,
} from '../../../../core/print-templates.service';
import { WeekPlanLoader } from '../week-plan-loader';
import { WeekPlanSources } from '../week-plan-model';
import { WeekPlanPrintPage } from './week-plan-print-page';

describe('WeekPlanPrintPage', () => {
  const template: PrintTemplate = {
    id: 't-1',
    ownerUserId: 'me',
    ownerGroupId: null,
    name: 'Ugeplan',
    paperSize: 'A3',
    defaultStartWeekday: 'Sunday',
    showWeekNumber: true,
    rows: [],
    guardianColors: [],
    babysitterColors: [],
  };

  async function settle(fixture: { detectChanges: () => void }): Promise<void> {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 1, 12)); // Thursday
  });

  const originalInnerWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth')!;

  // The preview reads the viewport width once, at construction, so set it before creating the page.
  function setViewport(width: number): void {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: width,
    });
  }

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', originalInnerWidth);
    vi.useRealTimers();
    document.head.querySelectorAll('style[data-week-plan-print]').forEach((s) => s.remove());
  });

  async function setup(
    start: string | null,
    get = vi.fn(async () => template),
    query: Record<string, string> = {},
    options: {
      params?: Record<string, string>;
      loadResult?: Partial<WeekPlanSources>;
    } = {},
  ) {
    const load = vi.fn(async (): Promise<WeekPlanSources> => ({
      meals: new Map(),
      pickups: new Map(),
      workDays: new Map(),
      nights: new Map(),
      occurrences: new Map(),
      names: new Map(),
      ...options.loadResult,
    }));

    await TestBed.configureTestingModule({
      imports: [WeekPlanPrintPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap(options.params ?? { templateId: 't-1' }),
              queryParamMap: convertToParamMap({ ...(start ? { start } : {}), ...query }),
            },
          },
        },
        { provide: PrintTemplatesService, useValue: { get } },
        { provide: WeekPlanLoader, useValue: { load } },
        {
          provide: UsersService,
          useValue: {
            ensureCurrentUser: vi.fn(async () => ({ id: 'me' }) as CurrentUser),
            timeZoneId: () => 'Europe/Copenhagen',
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WeekPlanPrintPage);
    await settle(fixture);
    return { fixture, load, get, root: fixture.nativeElement as HTMLElement };
  }

  it('injects exactly one @page style for the template’s paper and removes it on destroy', async () => {
    const { fixture } = await setup('2026-10-05');

    const styles = document.head.querySelectorAll('style[data-week-plan-print]');
    expect(styles).toHaveLength(1);
    expect(styles[0].textContent).toContain('@page { size: A3 landscape; margin: 8mm; }');

    fixture.destroy();
    expect(document.head.querySelectorAll('style[data-week-plan-print]')).toHaveLength(0);
  });

  it('adds no @page style when the page is left before the template arrives', async () => {
    let resolve!: (t: PrintTemplate) => void;
    const { fixture } = await setup(
      '2026-10-05',
      vi.fn(() => new Promise<PrintTemplate>((r) => (resolve = r))),
    );

    fixture.destroy();
    resolve(template);
    await new Promise((r) => setTimeout(r, 0));

    expect(document.head.querySelectorAll('style[data-week-plan-print]')).toHaveLength(0);
  });

  it('renders the sheet for the requested start date', async () => {
    const { load, root } = await setup('2026-10-05');

    expect(load).toHaveBeenCalledWith(template, '2026-10-05');
    expect(root.querySelector('app-week-plan-sheet')).toBeTruthy();
    expect(root.querySelector('[role="columnheader"]')?.textContent).toContain('Week 41');
  });

  it('is one main landmark with a hidden Week plan h1', async () => {
    const { root } = await setup('2026-10-05');

    expect(root.querySelector('main')).not.toBeNull();
    const h1 = root.querySelector('h1');
    expect(h1?.textContent?.trim()).toBe('Week plan');
    expect(h1?.classList.contains('sr-only')).toBe(true);
  });

  it('falls back to the next default start weekday for a missing or malformed date', async () => {
    const { load } = await setup('next tuesday');

    // Default start weekday is Sunday; the next one on or after Thursday 2026-10-01.
    expect(load).toHaveBeenCalledWith(template, '2026-10-04');
  });

  it('reloads with a new date and keeps it in the URL', async () => {
    const { fixture, load, root } = await setup('2026-10-05');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    const input = root.querySelector<HTMLInputElement>('app-date-select input')!;
    input.value = '2026-10-12';
    input.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(load).toHaveBeenLastCalledWith(template, '2026-10-12');
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { start: '2026-10-12' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('toggles subtasks without refetching, keeping the choice in the URL', async () => {
    const { fixture, load, root } = await setup('2026-10-05');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const toggle = root.querySelector<HTMLButtonElement>('app-toggle button')!;

    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Include subtasks');

    toggle.click();
    await settle(fixture);

    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { subtasks: '1' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(load).toHaveBeenCalledTimes(1);

    toggle.click();
    await settle(fixture);

    expect(navigate).toHaveBeenLastCalledWith([], {
      queryParams: { subtasks: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('starts with subtasks included when the URL asks for them', async () => {
    const { root } = await setup('2026-10-05', undefined, { subtasks: '1' });

    expect(root.querySelector('app-toggle button')?.getAttribute('aria-checked')).toBe('true');
  });

  it('toggles a QR code to the login page, keeping the choice in the URL', async () => {
    const { fixture, load, root } = await setup('2026-10-05');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const toggle = root.querySelectorAll<HTMLButtonElement>('app-toggle button')[1]!;

    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Include QR code');
    expect(root.querySelector('app-week-plan-sheet svg path[d]')).toBeNull();

    toggle.click();
    await settle(fixture);

    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(root.querySelector('app-week-plan-sheet svg path[d]')).not.toBeNull();
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { qr: '1' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(load).toHaveBeenCalledTimes(1);

    toggle.click();
    await settle(fixture);

    expect(root.querySelector('app-week-plan-sheet svg path[d]')).toBeNull();
    expect(navigate).toHaveBeenLastCalledWith([], {
      queryParams: { qr: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('starts with the QR code included when the URL asks for it', async () => {
    const { root } = await setup('2026-10-05', undefined, { qr: '1' });

    const toggles = root.querySelectorAll('app-toggle button');
    expect(toggles[0]?.getAttribute('aria-checked')).toBe('false');
    expect(toggles[1]?.getAttribute('aria-checked')).toBe('true');
  });

  it('focuses Print once the sheet is ready', async () => {
    const { root } = await setup('2026-10-05');

    expect(document.activeElement?.textContent?.trim()).toBe('Print');
    expect(root.contains(document.activeElement)).toBe(true);
  });

  it('does not pull focus back to Print when the date changes', async () => {
    const { fixture, root } = await setup('2026-10-05');
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const input = root.querySelector<HTMLInputElement>('app-date-select input')!;

    input.focus();
    input.value = '2026-10-12';
    input.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(document.activeElement).toBe(input);
  });

  it('prints through the browser', async () => {
    const { root } = await setup('2026-10-05');
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);

    Array.from(root.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Print')!
      .click();

    expect(print).toHaveBeenCalledOnce();
  });

  interface PrintPageInternals {
    changeDate(date: string): void;
  }
  const changeDate = (fixture: { componentInstance: unknown }, date: string) =>
    (fixture.componentInstance as PrintPageInternals).changeDate(date);

  const PX_PER_MM = 96 / 25.4;

  it.each(['x2026-10-05', '2026-10-05x'])(
    'ignores a start query parameter with stray characters (%s)',
    async (start) => {
      const { load } = await setup(start);

      expect(load).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledWith(template, '2026-10-04');
    },
  );

  it.each(['x2026-10-12', '2026-10-12x', 'not a date'])(
    'rejects an invalid date (%s) from the date picker',
    async (date) => {
      const { fixture, load, root } = await setup('2026-10-05');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      changeDate(fixture, date);
      await settle(fixture);

      expect(navigate).not.toHaveBeenCalled();
      expect(load).toHaveBeenCalledTimes(1);
      expect(load).not.toHaveBeenCalledWith(template, date);
      expect(root.querySelector<HTMLInputElement>('app-date-select input')!.value).toBe(
        '2026-10-05',
      );
    },
  );

  it('accepts a valid date from the date picker', async () => {
    const { fixture, load } = await setup('2026-10-05');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    changeDate(fixture, '2026-10-12');
    await settle(fixture);

    expect(navigate).toHaveBeenCalledOnce();
    expect(load).toHaveBeenLastCalledWith(template, '2026-10-12');
  });

  describe('preview size', () => {
    function preview(root: HTMLElement) {
      const box =
        root.querySelector<HTMLElement>('app-week-plan-sheet')!.parentElement!.parentElement!;
      return {
        width: parseFloat(box.style.width),
        height: parseFloat(box.style.height),
        scale: parseFloat(
          (box.firstElementChild as HTMLElement).style.getPropertyValue('--preview-scale'),
        ),
      };
    }

    it.each([
      { paper: 'A3', width: 404, height: 281 },
      { paper: 'A4', width: 281, height: 194 },
    ] as const)(
      'scales a $paper sheet down to fit a narrow viewport',
      async ({ paper, width, height }) => {
        setViewport(800);
        const { root } = await setup(
          '2026-10-05',
          vi.fn(async () => ({ ...template, paperSize: paper })),
        );

        const expectedScale = (800 - 32) / (width * PX_PER_MM);
        const size = preview(root);
        expect(size.scale).toBeCloseTo(expectedScale, 3);
        expect(size.width).toBeCloseTo(width * PX_PER_MM * expectedScale, 1);
        expect(size.height).toBeCloseTo(height * PX_PER_MM * expectedScale, 1);
      },
    );

    it('never scales the sheet up on a wide viewport', async () => {
      setViewport(3000);
      const { root } = await setup('2026-10-05');

      const size = preview(root);
      expect(size.scale).toBe(1);
      expect(size.width).toBeCloseTo(404 * PX_PER_MM, 1);
      expect(size.height).toBeCloseTo(281 * PX_PER_MM, 1);
    });

    it('rescales when the window is resized', async () => {
      setViewport(800);
      const { fixture, root } = await setup('2026-10-05');
      expect(preview(root).scale).toBeCloseTo((800 - 32) / (404 * PX_PER_MM), 3);

      setViewport(1000);
      window.dispatchEvent(new Event('resize'));
      await settle(fixture);

      const size = preview(root);
      const expectedScale = (1000 - 32) / (404 * PX_PER_MM);
      expect(size.scale).toBeCloseTo(expectedScale, 3);
      expect(size.width).toBeCloseTo(404 * PX_PER_MM * expectedScale, 1);
    });
  });

  it('loads the template named by the route', async () => {
    const { get } = await setup('2026-10-05');

    expect(get).toHaveBeenCalledWith('t-1');
  });

  it('asks for an empty template id when the route has none', async () => {
    const { get } = await setup('2026-10-05', undefined, {}, { params: {} });

    expect(get).toHaveBeenCalledWith('');
  });

  it('encodes the login page url into the QR code', async () => {
    const { root } = await setup('2026-10-05', undefined, { qr: '1' });

    const url = new URL('login', document.baseURI).href;
    const { data } = encode(url, { ecc: 'M', border: 2 });
    const expected = data
      .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
      .join('');
    expect(root.querySelector('app-week-plan-sheet svg path[d]')?.getAttribute('d')).toBe(expected);
  });

  it('prints the translated pickup and overnight labels', async () => {
    const withRows: PrintTemplate = {
      ...template,
      rows: [
        { ...emptyRow('Pickup', 'Pickup'), childId: 'c1' },
        { ...emptyRow('NightDuty', 'Night'), childId: 'c1' },
      ],
    };
    const pickup = (assignee: object, date: string, slot: 'DropOff' | 'PickUp') =>
      ({ assignee, date, slot }) as PickupOccurrence;
    const night = {
      date: '2026-10-05',
      status: {
        kind: 2,
        entry: { responsible: { kind: 2, hostName: 'Emma', location: '' } },
        source: 'Pattern',
        scheduled: null,
      },
    } as Night;
    const { root } = await setup(
      '2026-10-05',
      vi.fn(async () => withRows),
      {},
      {
        loadResult: {
          pickups: new Map([
            [
              'c1',
              [
                pickup({ kind: 1 }, '2026-10-05', 'DropOff'),
                pickup(
                  { kind: 3, hostName: 'Emma', location: '', contactInfo: '' },
                  '2026-10-05',
                  'PickUp',
                ),
                pickup(
                  { kind: 4, guardianId: 'g', babysitterId: 'b', name: '' },
                  '2026-10-06',
                  'PickUp',
                ),
              ],
            ],
          ]),
          nights: new Map([['c1', [night]]]),
        },
      },
    );

    const text = root.querySelector('app-week-plan-sheet')!.textContent ?? '';
    expect(text).toContain('Alone');
    expect(text).toContain('Playdate: Emma');
    expect(text).toContain('Babysitter');
    expect(text).toContain('Overnight: Emma');
  });

  it('shows an error when the template can’t be loaded', async () => {
    const { root } = await setup(
      '2026-10-05',
      vi.fn(async () => {
        throw new Error('404');
      }),
    );

    expect(root.textContent).toContain('Unable to load this template.');
    expect(document.head.querySelectorAll('style[data-week-plan-print]')).toHaveLength(0);
  });
});
