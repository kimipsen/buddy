import { TestBed } from '@angular/core/testing';
import { encode } from 'uqr';
import { describe, expect, it } from 'vitest';

import { WeekPlanModel } from '../week-plan-model';
import { WeekPlanSheet } from './week-plan-sheet';

describe('WeekPlanSheet', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: `2026-09-${28 + i}`,
    weekday: `Day ${i}`,
    dayLabel: `${28 + i} Sep`,
  }));

  function model(overrides: Partial<WeekPlanModel> = {}): WeekPlanModel {
    return {
      paperSize: 'A4',
      weekLabel: 'Week 40',
      days,
      rows: [
        {
          kind: 'Pickup',
          label: 'Aflevere / Hente',
          heightWeight: 1,
          unavailable: false,
          cells: [
            {
              type: 'pickup',
              dropOff: { text: 'Far', icon: null, color: '#2563eb' },
              pickUp: { text: 'Mor', icon: null, color: null },
            },
            ...Array(6).fill({ type: 'blank' }),
          ],
        },
        {
          kind: 'CalendarEvents',
          label: 'Signes aktiviteter',
          heightWeight: 3,
          unavailable: false,
          cells: [
            {
              type: 'list',
              items: [{ time: '16:00', text: 'Kor', assignee: 'Signe', subtasks: [] }],
              overflow: 2,
            },
            { type: 'checklist', items: [{ text: 'Affald + pant', subtasks: [] }], overflow: 0 },
            { type: 'mark' },
            { type: 'text', value: { text: 'Stil', icon: '🏢', color: '#0ea5e9' } },
            ...Array(3).fill({ type: 'blank' }),
          ],
        },
        {
          kind: 'CalendarMarker',
          label: 'Privat',
          heightWeight: 1,
          unavailable: true,
          cells: Array(7).fill({ type: 'blank' }),
        },
      ],
      ...overrides,
    };
  }

  async function render(value: WeekPlanModel, qrCodeUrl?: string): Promise<HTMLElement> {
    await TestBed.configureTestingModule({ imports: [WeekPlanSheet] }).compileComponents();
    const fixture = TestBed.createComponent(WeekPlanSheet);
    fixture.componentRef.setInput('model', value);
    if (qrCodeUrl !== undefined) {
      fixture.componentRef.setInput('qrCodeUrl', qrCodeUrl);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders a header row and one row per template row, sized by height weight', async () => {
    const root = await render(model());
    const sheet = root.querySelector<HTMLElement>('[role="table"]')!;

    expect(sheet.getAttribute('aria-label')).toBe('Week 40');
    expect(root.querySelectorAll('[role="columnheader"]')).toHaveLength(8);
    const headers = Array.from(root.querySelectorAll('[role="rowheader"]'));
    expect(headers.map((h) => h.querySelector('span')?.textContent?.trim())).toEqual([
      'Aflevere / Hente',
      'Signes aktiviteter',
      'Privat',
    ]);
    // Only the row whose source failed carries the note.
    expect(headers.map((h) => h.textContent?.includes('Not available'))).toEqual([
      false,
      false,
      true,
    ]);
    expect(sheet.style.gridTemplateRows).toBe('auto 1fr 3fr 1fr');
  });

  it('sizes A4 in millimetres and scales the font up for A3', async () => {
    const a4 = (await render(model())).querySelector<HTMLElement>('[role="table"]')!;
    expect(a4.style.width).toBe('281mm');
    expect(a4.style.height).toBe('194mm');
    expect(a4.style.fontSize).toBe('9pt');
    TestBed.resetTestingModule();

    const a3 = (await render(model({ paperSize: 'A3' }))).querySelector<HTMLElement>(
      '[role="table"]',
    )!;
    expect(a3.style.width).toBe('404mm');
    expect(parseFloat(a3.style.fontSize)).toBeCloseTo(9 * Math.SQRT2, 3);
  });

  it('renders each cell kind', async () => {
    const root = await render(model());
    const cells = root.querySelectorAll('[role="cell"]');

    expect(cells[0].textContent).toContain('Far');
    expect(cells[0].textContent).toContain('Mor');
    expect(cells[0].querySelector('svg line')).toBeTruthy();
    expect(cells[7].textContent).toContain('16:00');
    expect(cells[7].textContent).toContain('Kor');
    expect(cells[7].textContent).toContain('(Signe)');
    expect(cells[7].textContent).toContain('+2');
    expect(cells[8].textContent).toContain('Affald + pant');
    expect(cells[9].textContent).toContain('✕');
    expect(cells[9].querySelector('.sr-only')?.textContent).toBe('Yes');
    expect(cells[10].textContent).toContain('Stil');
  });

  it('centres a text cell (a meal, a work location) both ways and wraps long words', async () => {
    const root = await render(model());
    const cell = root.querySelectorAll('[role="cell"]')[10];
    const wrapper = cell.firstElementChild!;
    const text = cell.querySelector('span')!;

    expect(wrapper.tagName).toBe('DIV');
    for (const name of ['flex', 'h-full', 'items-center', 'justify-center']) {
      expect(wrapper.classList).toContain(name);
    }
    expect(text.parentElement).toBe(wrapper);

    expect(text.classList).toContain('block');
    expect(text.classList).toContain('text-center');
    expect(text.classList).toContain('[overflow-wrap:anywhere]');
  });

  it('prints a night with who is on duty in their color and the note on a second line', async () => {
    const root = await render(
      model({
        rows: [
          {
            kind: 'NightDuty',
            label: 'Night',
            heightWeight: 1,
            unavailable: false,
            cells: [
              {
                type: 'night',
                who: { text: 'Dad', icon: null, color: '#f97316' },
                note: 'Screen night',
              },
              { type: 'night', who: null, note: 'Movie night' },
              ...Array(5).fill({ type: 'blank' }),
            ],
          },
        ],
      }),
    );
    const cells = root.querySelectorAll('[role="cell"]');
    const lines = cells[0].querySelectorAll('p');

    expect(lines[0].textContent?.trim()).toBe('Dad');
    expect((lines[0] as HTMLElement).style.color).toBe('rgb(249, 115, 22)');
    expect(lines[1].textContent?.trim()).toBe('Screen night');
    expect(cells[1].querySelectorAll('p')).toHaveLength(1);
    expect(cells[1].textContent).toContain('Movie night');
    for (const cell of [cells[0], cells[1]]) {
      const wrapper = cell.firstElementChild!;
      for (const name of ['flex', 'h-full', 'flex-col', 'justify-center']) {
        expect(wrapper.classList).toContain(name);
      }
      expect(cell.querySelector('p')!.parentElement).toBe(wrapper);
    }
    for (const line of [...Array.from(lines), cells[1].querySelector('p')!]) {
      expect(line.classList).toContain('text-center');
      expect(line.classList).toContain('[overflow-wrap:anywhere]');
    }
  });

  it('prints a routine’s subtasks nested under its parent, with their own tick boxes', async () => {
    const activities = model().rows[1];
    const root = await render(
      model({
        rows: [
          {
            ...activities,
            cells: [
              {
                type: 'list',
                items: [{ time: null, text: 'Morgenrutine', assignee: null, subtasks: ['Brush'] }],
                overflow: 0,
              },
              {
                type: 'checklist',
                items: [{ text: 'Morgenrutine', subtasks: ['Brush', 'Dress'] }],
                overflow: 0,
              },
              ...activities.cells.slice(2),
            ],
          },
        ],
      }),
    );
    const [list, checklist] = Array.from(root.querySelectorAll('[role="cell"]'));

    expect(list.querySelector('li ul li')?.textContent?.trim()).toBe('– Brush');
    const nested = Array.from(checklist.querySelectorAll('li ul li'));
    expect(nested.map((li) => li.textContent?.trim())).toEqual(['Brush', 'Dress']);
    expect(nested.every((li) => li.querySelector('span[aria-hidden="true"]'))).toBe(true);
  });

  it('prints agenda tasks with a tick box and appointments with a clock and their time', async () => {
    const root = await render(
      model({
        rows: [
          {
            kind: 'CalendarAgenda',
            label: 'Viggos uge',
            heightWeight: 2,
            unavailable: false,
            cells: [
              {
                type: 'agenda',
                items: [
                  { type: 'appointment', time: '16:00', text: 'Tandlæge', subtasks: [] },
                  { type: 'task', time: null, text: 'Lektier', subtasks: [] },
                ],
                overflow: 1,
              },
              ...Array(6).fill({ type: 'blank' }),
            ],
          },
        ],
      }),
    );
    const cell = root.querySelector('[role="cell"]')!;
    const appointment = cell.querySelector('[data-agenda-item="appointment"]')!;
    const task = cell.querySelector('[data-agenda-item="task"]')!;

    expect(appointment.textContent?.replace(/\s+/g, ' ').trim()).toBe('16:00 Tandlæge');
    expect(appointment.querySelector('svg circle')).not.toBeNull();
    expect(appointment.querySelector('span[style*="border"]')).toBeNull();
    expect(task.textContent?.trim()).toBe('Lektier');
    expect(task.querySelector('span[style*="border"]')).not.toBeNull();
    expect(task.querySelector('svg')).toBeNull();
    expect(cell.textContent).toContain('+1');
  });

  it('tells screen readers which pickup name is the drop-off and which the pick-up', async () => {
    const root = await render(model());
    const labels = Array.from(
      root.querySelectorAll('[role="cell"]')[0].querySelectorAll('.sr-only'),
    ).map((s) => s.textContent?.trim());

    expect(labels).toEqual(['Drop-off:', 'Pick-up:']);
  });

  it('keeps a long pickup label small enough to stay on its side of the diagonal', async () => {
    const pickupRow = model().rows[0];
    const root = await render(
      model({
        rows: [
          {
            ...pickupRow,
            cells: [
              {
                type: 'pickup',
                dropOff: { text: 'Far', icon: null, color: null },
                pickUp: { text: 'Playdate: Oscar’s family', icon: null, color: null },
              },
              ...pickupRow.cells.slice(1),
            ],
          },
        ],
      }),
    );
    const [dropOff, pickUp] = Array.from(
      root.querySelectorAll('[role="cell"]')[0].querySelectorAll<HTMLElement>(':scope > span'),
    );

    expect(dropOff.style.fontSize).toBe('1.2em');
    expect(pickUp.style.fontSize).toBe('0.9em');
    expect(pickUp.classList).toContain('text-right');
    expect(pickUp.classList).toContain('line-clamp-2');
  });

  it('leaves the week corner empty when the week number is hidden', async () => {
    const root = await render(model({ weekLabel: null }));

    expect(root.querySelector('[role="columnheader"]')?.textContent?.trim()).toBe('');
    expect(root.querySelector('[role="table"]')?.getAttribute('aria-label')).toBe('Week plan');
  });

  it('prints no QR code unless given a link', async () => {
    const root = await render(model());

    expect(root.querySelector('svg[shape-rendering="crispEdges"] path')).toBeNull();
  });

  it('prints a link as a QR code, one unit square per dark module, hidden from screen readers', async () => {
    const url = 'https://buddy.example/login';
    const root = await render(model(), url);
    const qr = root.querySelector<SVGElement>('svg[shape-rendering="crispEdges"]')!;

    const { size, data } = encode(url, { ecc: 'M', border: 2 });
    expect(qr.getAttribute('viewBox')).toBe(`0 0 ${size} ${size}`);
    expect(qr.getAttribute('aria-hidden')).toBe('true');
    expect(qr.querySelector('rect')?.getAttribute('width')).toBe(String(size));
    expect(qr.querySelector('rect')?.getAttribute('height')).toBe(String(size));
    const squares =
      qr
        .querySelector('path')
        ?.getAttribute('d')
        ?.match(/M\d+ \d+h1v1h-1z/g) ?? [];
    expect(squares).toHaveLength(data.flat().filter(Boolean).length);
    // The top-left finder pattern starts right after the two-module quiet zone.
    expect(squares[0]).toBe('M2 2h1v1h-1z');
    expect(squares).not.toContain('M0 0h1v1h-1z');
  });

  it('assembles the QR path from exactly the dark modules, with nothing between them', async () => {
    const url = 'a';
    const root = await render(model(), url);

    const { data } = encode(url, { ecc: 'M', border: 2 });
    const expected = data
      .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
      .join('');
    expect(root.querySelector('svg[shape-rendering="crispEdges"] path')?.getAttribute('d')).toBe(
      expected,
    );
  });

  it('prints a pickup label of exactly ten characters at full size and eleven smaller', async () => {
    const pickupRow = model().rows[0];
    const root = await render(
      model({
        rows: [
          {
            ...pickupRow,
            cells: [
              {
                type: 'pickup',
                dropOff: { text: '0123456789', icon: null, color: null },
                pickUp: { text: '01234567890', icon: null, color: null },
              },
              ...pickupRow.cells.slice(1),
            ],
          },
        ],
      }),
    );
    const [dropOff, pickUp] = Array.from(
      root.querySelectorAll('[role="cell"]')[0].querySelectorAll<HTMLElement>(':scope > span'),
    );

    expect(dropOff.style.fontSize).toBe('1.2em');
    expect(pickUp.style.fontSize).toBe('0.9em');
  });
});
