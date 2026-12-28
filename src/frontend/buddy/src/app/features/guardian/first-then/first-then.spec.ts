import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CalendarOccurrence, CalendarsService } from '../../../core/calendars.service';
import {
  FirstThenBoard,
  FirstThenService,
  GuardianFirstThen,
} from '../../../core/first-then.service';
import { ChildSummary, GuardiansService } from '../../../core/guardians.service';
import { nestOccurrence } from '../../../../testing/occurrence-fixture';
import {
  GUARDIAN_FIRST_THEN_POLL_MS,
  GuardianFirstThen as GuardianFirstThenPage,
} from './first-then';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 4; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

const TODAY = '2026-10-14';

function child(id: string, givenName: string): ChildSummary {
  return { id, name: { givenName, familyName: 'Hansen' }, timeZoneId: 'UTC' } as ChildSummary;
}

function board(overrides: Partial<FirstThenBoard> = {}): FirstThenBoard {
  return {
    revision: 3,
    state: 'Waiting',
    first: { title: 'Homework', icon: '📚' },
    then: { title: 'iPad', icon: '📱' },
    thenMinutes: 20,
    unlockedAt: null,
    lastModifiedAt: `${TODAY}T10:00:00Z`,
    lastModifiedByName: 'Sara',
    ...overrides,
  };
}

const none: FirstThenBoard = {
  ...board(),
  revision: 0,
  state: 'None',
  first: null,
  then: null,
  thenMinutes: null,
  lastModifiedByName: null,
};

function view(b: FirstThenBoard, overrides: Partial<GuardianFirstThen> = {}): GuardianFirstThen {
  return { board: b, recentFirsts: [], recentThens: [], ...overrides };
}

function task(title: string, assignedTo: string): CalendarOccurrence {
  return nestOccurrence<CalendarOccurrence>({
    itemId: title,
    kind: 'Task',
    title,
    icon: '✏️',
    iconOverride: null,
    color: '#112233',
    startsAt: null,
    endsAt: null,
    dueAt: `${TODAY}T16:00:00Z`,
    isAllDay: false,
    isCompleted: false,
    createdBy: 'guardian-1',
    lastModifiedBy: 'guardian-1',
    assignedTo,
    calendarId: 'cal-1',
    calendarName: 'Home',
    parentTitle: null,
    subtaskId: null,
  } as never);
}

interface Options {
  children?: ChildSummary[];
  views?: Record<string, GuardianFirstThen>;
  firstThen?: Partial<FirstThenService>;
  occurrences?: () => Promise<CalendarOccurrence[]>;
}

describe('GuardianFirstThen', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function setup(options: Options = {}) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00`));

    const views = options.views ?? { emil: view(board()) };
    const firstThen = {
      getBoard: vi.fn(async (childId: string) => views[childId] ?? view(none)),
      setBoard: vi.fn(async () => board()),
      act: vi.fn(async () => board()),
      ...options.firstThen,
    };
    const guardians: Partial<GuardiansService> = {
      listMyChildren: vi.fn(async () => options.children ?? [child('emil', 'Emil')]),
    };
    const calendars: Partial<CalendarsService> = {
      listTodayOccurrences: vi.fn(options.occurrences ?? (async () => [])),
    };

    await TestBed.configureTestingModule({
      imports: [GuardianFirstThenPage],
      providers: [
        provideRouter([]),
        { provide: FirstThenService, useValue: firstThen },
        { provide: GuardiansService, useValue: guardians },
        { provide: CalendarsService, useValue: calendars },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(GuardianFirstThenPage);
    await settle(fixture);

    return { fixture, compiled: fixture.nativeElement as HTMLElement, firstThen };
  }

  function button(compiled: HTMLElement, text: string): HTMLButtonElement | undefined {
    return [...compiled.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
  }

  function chip(compiled: HTMLElement, title: string): HTMLButtonElement | undefined {
    return [...compiled.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((b) =>
      b.textContent?.includes(title),
    );
  }

  function state(compiled: HTMLElement): string {
    return (
      compiled.querySelector('[data-testid="guardian-first-then-state"]')?.textContent?.trim() ?? ''
    );
  }

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  async function switchTo(
    fixture: ComponentFixture<unknown>,
    compiled: HTMLElement,
    index: number,
  ): Promise<void> {
    const select = compiled.querySelector<HTMLSelectElement>('#firstThenChildId')!;
    select.value = select.options[index].value;
    select.dispatchEvent(new Event('change'));
    await settle(fixture);
  }

  function statusNote(compiled: HTMLElement): Element | null {
    return compiled.querySelector('[role="status"]');
  }

  function errorAlert(compiled: HTMLElement): Element | null {
    return compiled.querySelector('[role="alert"]');
  }

  const changedError = () =>
    new HttpErrorResponse({ status: 409, error: { code: 'first_then_board_changed' } });

  it('shows the current waiting board with who changed it, Mark done and End', async () => {
    const { compiled, firstThen } = await setup();

    expect(firstThen.getBoard).toHaveBeenCalledWith('emil');
    const shown = compiled.querySelector('[data-testid="guardian-first-then-board"]')!;
    expect(shown.textContent).toContain('Homework');
    expect(shown.textContent).toContain('iPad');
    expect(shown.textContent).toContain('20 min');
    expect(state(compiled)).toContain('Homework');
    expect(state(compiled)).not.toContain('From yesterday');
    expect(compiled.textContent).toContain('Sara');
    expect(button(compiled, 'Mark done')).toBeDefined();
    expect(button(compiled, 'Undo')).toBeUndefined();
    expect(button(compiled, 'End board')).toBeDefined();
  });

  it('marks the First done with the revision shown, then reloads the board', async () => {
    const { fixture, compiled, firstThen } = await setup();

    button(compiled, 'Mark done')!.click();
    await settle(fixture);

    expect(firstThen.act).toHaveBeenCalledWith('emil', 'first/complete', 3);
    expect(firstThen.getBoard).toHaveBeenCalledTimes(2);
  });

  it('offers Undo on an unlocked board and ends it', async () => {
    const { fixture, compiled, firstThen } = await setup({
      views: { emil: view(board({ state: 'Unlocked', unlockedAt: `${TODAY}T10:00:00Z` })) },
    });

    expect(state(compiled)).toContain('iPad');
    expect(button(compiled, 'Mark done')).toBeUndefined();

    button(compiled, 'Undo')!.click();
    await settle(fixture);
    expect(firstThen.act).toHaveBeenCalledWith('emil', 'first/reopen', 3);

    button(compiled, 'End board')!.click();
    await settle(fixture);
    expect(firstThen.act).toHaveBeenCalledWith('emil', 'end', 3);
  });

  it('labels a board left over from yesterday', async () => {
    const { compiled } = await setup({
      views: { emil: view(board({ lastModifiedAt: '2026-10-13T10:00:00Z' })) },
    });

    expect(state(compiled)).toContain('From yesterday');
  });

  it('keeps the board and its revision on screen when a poll fails', async () => {
    let fail = false;
    const { fixture, compiled, firstThen } = await setup({
      firstThen: {
        getBoard: vi.fn(async () => {
          if (fail) {
            throw new HttpErrorResponse({ status: 0 });
          }
          return view(board());
        }),
      },
    });

    fail = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await settle(fixture);

    expect(firstThen.getBoard).toHaveBeenCalledTimes(2);
    expect(compiled.querySelector('[data-testid="guardian-first-then-board"]')).not.toBeNull();
    button(compiled, 'Mark done')!.click();
    await settle(fixture);
    expect(firstThen.act).toHaveBeenCalledWith('emil', 'first/complete', 3);
  });

  it('says there is no board when none is current', async () => {
    const { compiled } = await setup({ views: { emil: view(none) } });

    expect(compiled.querySelector('[data-testid="guardian-first-then-none"]')).not.toBeNull();
    expect(button(compiled, 'End board')).toBeUndefined();
  });

  it('shows a note instead of an error when the board changed meanwhile', async () => {
    const { fixture, compiled } = await setup({
      firstThen: {
        act: vi.fn(async () => {
          throw new HttpErrorResponse({
            status: 409,
            error: { code: 'first_then_board_changed' },
          });
        }),
      },
    });

    button(compiled, 'Mark done')!.click();
    await settle(fixture);

    expect(compiled.querySelector('[role="status"]')).not.toBeNull();
    expect(compiled.querySelector('[role="alert"]')).toBeNull();
  });

  it('treats the central concurrency conflict as a changed board too', async () => {
    const { fixture, compiled } = await setup({
      firstThen: {
        act: vi.fn(async () => {
          throw new HttpErrorResponse({ status: 409, error: { code: 'concurrency_conflict' } });
        }),
      },
    });

    button(compiled, 'End board')!.click();
    await settle(fixture);

    expect(compiled.querySelector('[role="status"]')).not.toBeNull();
    expect(compiled.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps the draft when saving fails', async () => {
    const { fixture, compiled } = await setup({
      views: { emil: view(none) },
      firstThen: {
        setBoard: vi.fn(async () => {
          throw new HttpErrorResponse({ status: 500 });
        }),
      },
    });

    chip(compiled, 'Homework')!.click();
    chip(compiled, 'iPad')!.click();
    await settle(fixture);
    button(compiled, 'Show to Emil')!.click();
    await settle(fixture);

    expect(compiled.querySelector('[role="alert"]')).not.toBeNull();
    expect(compiled.querySelector<HTMLInputElement>('#firstThenFirstTitle')!.value).toBe(
      'Homework',
    );
  });

  it('shows a translated error when an action fails', async () => {
    const { fixture, compiled } = await setup({
      firstThen: {
        act: vi.fn(async () => {
          throw new HttpErrorResponse({ status: 500 });
        }),
      },
    });

    button(compiled, 'End board')!.click();
    await settle(fixture);

    const alert = compiled.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert!.textContent).not.toContain('firstThen.');
  });

  it('sets a new board from the form with the current revision', async () => {
    const { fixture, compiled, firstThen } = await setup({ views: { emil: view(none) } });

    const set = (id: string, value: string) => {
      const input = compiled.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    set('firstThenFirstTitle', 'Homework');
    set('firstThenFirstIcon', '📚');
    set('firstThenThenTitle', 'iPad');
    set('firstThenThenIcon', '📱');
    await settle(fixture);

    button(compiled, 'Show to Emil')!.click();
    await settle(fixture);

    expect(firstThen.setBoard).toHaveBeenCalledWith('emil', {
      revision: 0,
      first: { title: 'Homework', icon: '📚' },
      then: { title: 'iPad', icon: '📱' },
      thenMinutes: null,
    });
    expect(compiled.querySelector<HTMLInputElement>('#firstThenFirstTitle')!.value).toBe('');
  });

  it("offers the selected child's open tasks as First suggestions", async () => {
    const { compiled } = await setup({
      occurrences: async () => [task('Maths p. 12', 'emil'), task('Piano', 'ida')],
    });

    expect(chip(compiled, 'Maths p. 12')).toBeDefined();
    expect(compiled.textContent).not.toContain('Piano');
  });

  it('keeps the page working when today’s tasks fail to load', async () => {
    const { compiled } = await setup({
      occurrences: async () => {
        throw new Error('offline');
      },
    });

    expect(button(compiled, 'Show to Emil')).toBeDefined();
  });

  it('keeps what is typed for another child when a board save finishes late', async () => {
    const save = deferred<FirstThenBoard>();
    const { fixture, compiled, firstThen } = await setup({
      children: [child('emil', 'Emil'), child('ida', 'Ida')],
      views: { emil: view(none), ida: view(none) },
      firstThen: { setBoard: vi.fn(() => save.promise) },
    });

    chip(compiled, 'Homework')!.click();
    chip(compiled, 'iPad')!.click();
    await settle(fixture);
    button(compiled, 'Show to Emil')!.click();
    await settle(fixture);
    expect(firstThen.setBoard).toHaveBeenCalledWith('emil', expect.anything());

    await switchTo(fixture, compiled, 1);
    const first = compiled.querySelector<HTMLInputElement>('#firstThenFirstTitle')!;
    first.value = 'Reading';
    first.dispatchEvent(new Event('input'));
    await settle(fixture);

    save.resolve(board());
    await settle(fixture);

    expect(compiled.querySelector<HTMLInputElement>('#firstThenFirstTitle')!.value).toBe('Reading');
  });

  it('does not offer a late saved board to the other child', async () => {
    const save = deferred<FirstThenBoard>();
    const { fixture, compiled } = await setup({
      children: [child('emil', 'Emil'), child('ida', 'Ida')],
      views: { emil: view(none), ida: view(none) },
      firstThen: { setBoard: vi.fn(() => save.promise) },
    });

    chip(compiled, 'Homework')!.click();
    chip(compiled, 'iPad')!.click();
    await settle(fixture);
    button(compiled, 'Show to Emil')!.click();
    await settle(fixture);
    await switchTo(fixture, compiled, 1);

    save.resolve(board());
    await settle(fixture);

    expect(compiled.querySelector<HTMLInputElement>('#firstThenFirstTitle')!.value).toBe('');
    expect(button(compiled, 'Show to Ida')!.disabled).toBe(true);
  });

  it('switches child with the selector', async () => {
    const { fixture, compiled, firstThen } = await setup({
      children: [child('emil', 'Emil'), child('ida', 'Ida')],
      views: { emil: view(board()), ida: view(none) },
    });

    const select = compiled.querySelector<HTMLSelectElement>('#firstThenChildId')!;
    select.value = select.options[1].value;
    select.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(firstThen.getBoard).toHaveBeenLastCalledWith('ida');
    expect(compiled.querySelector('[data-testid="guardian-first-then-none"]')).not.toBeNull();
    expect(button(compiled, 'Show to Ida')).toBeDefined();
  });

  it('says so when the guardian has no children', async () => {
    const { compiled, firstThen } = await setup({ children: [] });

    expect(firstThen.getBoard).not.toHaveBeenCalled();
    expect(compiled.querySelector('#firstThenChildId')).toBeNull();
  });

  it('shows no changed note initially', async () => {
    const { compiled } = await setup();

    expect(statusNote(compiled)).toBeNull();
  });

  it('shows no today group when the occurrences fail to load', async () => {
    const { compiled } = await setup({
      views: { emil: view(none) },
      occurrences: async () => {
        throw new Error('offline');
      },
    });

    expect(compiled.textContent).not.toContain('From today');
  });

  it('shows the load error, not the board or the none-state, when a child load fails first time', async () => {
    const { fixture, compiled } = await setup({
      children: [child('emil', 'Emil'), child('ida', 'Ida')],
      firstThen: {
        getBoard: vi.fn(async (childId: string) => {
          if (childId === 'ida') {
            throw new HttpErrorResponse({ status: 500 });
          }
          return view(board());
        }),
      },
    });
    expect(compiled.querySelector('[data-testid="guardian-first-then-board"]')).not.toBeNull();

    await switchTo(fixture, compiled, 1);

    expect(compiled.querySelector('[data-testid="guardian-first-then-board"]')).toBeNull();
    expect(compiled.querySelector('[data-testid="guardian-first-then-none"]')).toBeNull();
    expect(compiled.textContent).toContain('Could not');
  });

  it('clears the action error when switching child', async () => {
    const { fixture, compiled } = await setup({
      children: [child('emil', 'Emil'), child('ida', 'Ida')],
      views: { emil: view(board()), ida: view(none) },
      firstThen: {
        act: vi.fn(async () => {
          throw new HttpErrorResponse({ status: 500 });
        }),
      },
    });
    button(compiled, 'End board')!.click();
    await settle(fixture);
    expect(errorAlert(compiled)).not.toBeNull();

    await switchTo(fixture, compiled, 1);

    expect(errorAlert(compiled)).toBeNull();
  });

  it('clears the changed note when switching child', async () => {
    const { fixture, compiled } = await setup({
      children: [child('emil', 'Emil'), child('ida', 'Ida')],
      views: { emil: view(board()), ida: view(none) },
      firstThen: {
        act: vi.fn(async () => {
          throw changedError();
        }),
      },
    });
    button(compiled, 'End board')!.click();
    await settle(fixture);
    expect(statusNote(compiled)).not.toBeNull();

    await switchTo(fixture, compiled, 1);

    expect(statusNote(compiled)).toBeNull();
  });

  it('clears the changed note when the next action succeeds', async () => {
    const act = vi
      .fn<FirstThenService['act']>()
      .mockRejectedValueOnce(changedError())
      .mockResolvedValue(board());
    const { fixture, compiled } = await setup({ firstThen: { act } });
    button(compiled, 'End board')!.click();
    await settle(fixture);
    expect(statusNote(compiled)).not.toBeNull();

    button(compiled, 'End board')!.click();
    await settle(fixture);

    expect(statusNote(compiled)).toBeNull();
    expect(errorAlert(compiled)).toBeNull();
  });

  it('clears the error when the next action succeeds', async () => {
    const act = vi
      .fn<FirstThenService['act']>()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValue(board());
    const { fixture, compiled } = await setup({ firstThen: { act } });
    button(compiled, 'End board')!.click();
    await settle(fixture);
    expect(errorAlert(compiled)).not.toBeNull();

    button(compiled, 'End board')!.click();
    await settle(fixture);

    expect(errorAlert(compiled)).toBeNull();
  });

  it('clears the error when the next action ends in a changed note', async () => {
    const act = vi
      .fn<FirstThenService['act']>()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockRejectedValueOnce(changedError());
    const { fixture, compiled } = await setup({ firstThen: { act } });
    button(compiled, 'End board')!.click();
    await settle(fixture);

    button(compiled, 'End board')!.click();
    await settle(fixture);

    expect(errorAlert(compiled)).toBeNull();
    expect(statusNote(compiled)).not.toBeNull();
  });

  it('runs only one action when Mark done and End board are clicked in the same tick', async () => {
    const pending = deferred<FirstThenBoard>();
    const { fixture, compiled, firstThen } = await setup({
      firstThen: { act: vi.fn(() => pending.promise) },
    });

    button(compiled, 'Mark done')!.click();
    button(compiled, 'End board')!.click();
    await settle(fixture);

    expect(firstThen.act).toHaveBeenCalledTimes(1);
    expect(firstThen.act).toHaveBeenCalledWith('emil', 'first/complete', 3);

    pending.resolve(board());
    await settle(fixture);
  });

  it('disables Mark done and End board while an action is pending', async () => {
    const pending = deferred<FirstThenBoard>();
    const { fixture, compiled } = await setup({
      firstThen: { act: vi.fn(() => pending.promise) },
    });
    expect(button(compiled, 'Mark done')!.disabled).toBe(false);
    expect(button(compiled, 'End board')!.disabled).toBe(false);

    button(compiled, 'Mark done')!.click();
    await settle(fixture);
    expect(button(compiled, 'Mark done')!.disabled).toBe(true);
    expect(button(compiled, 'End board')!.disabled).toBe(true);

    pending.resolve(board());
    await settle(fixture);
    expect(button(compiled, 'Mark done')!.disabled).toBe(false);
    expect(button(compiled, 'End board')!.disabled).toBe(false);
  });

  it('shows no child name in the form when the selected child is unknown', async () => {
    const { fixture, compiled } = await setup({ views: { emil: view(none) } });

    // selectChild is protected; a stale id from outside the list must not name a child.
    (fixture.componentInstance as unknown as { selectChild(id: string): void }).selectChild(
      'ghost',
    );
    await settle(fixture);

    expect(button(compiled, 'Show to')).toBeDefined();
  });

  it('polls the board while open and stops when destroyed', async () => {
    const intervals = vi.spyOn(globalThis, 'setInterval');
    const cleared = vi.spyOn(globalThis, 'clearInterval');
    const { fixture } = await setup();

    expect(intervals).toHaveBeenCalledWith(expect.any(Function), GUARDIAN_FIRST_THEN_POLL_MS);

    fixture.destroy();
    expect(cleared).toHaveBeenCalled();
  });
});
