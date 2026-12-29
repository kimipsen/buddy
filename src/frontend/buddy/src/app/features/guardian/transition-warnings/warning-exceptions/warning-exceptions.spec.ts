import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { nestOccurrence } from '../../../../../testing/occurrence-fixture';
import { CalendarOccurrence, CalendarsService } from '../../../../core/calendars.service';
import {
  ChildTransitionWarnings,
  ItemWarningOverrideDetail,
  TransitionWarningsService,
} from '../../../../core/transition-warnings.service';
import { WarningExceptions } from './warning-exceptions';

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 3; round++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

function occurrence(
  itemId: string,
  title: string,
  fields: Partial<CalendarOccurrence> & { subtaskId?: string; parentTitle?: string } = {},
): CalendarOccurrence {
  return nestOccurrence<CalendarOccurrence>({
    itemId,
    kind: 'Event',
    title,
    icon: '📅',
    iconOverride: null,
    color: '#0f0',
    startsAt: '2026-10-14T14:00:00Z',
    isAllDay: false,
    isCompleted: false,
    createdBy: 'g',
    lastModifiedBy: 'g',
    assignedTo: null,
    calendarId: 'cal',
    calendarName: 'Family',
    ...fields,
  } as never);
}

const FOOTBALL: ItemWarningOverrideDetail = {
  itemId: 'football',
  title: 'Football',
  icon: '⚽',
  kind: 'Event',
  leadMinutes: [30, 10],
};

describe('WarningExceptions', () => {
  afterEach(() => vi.useRealTimers());

  async function setup(
    overrides: ItemWarningOverrideDetail[] = [],
    apiOverrides: Partial<
      Record<'setOverride' | 'clearOverride', (...args: never[]) => unknown>
    > = {},
  ) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 13, 9, 0));
    const updated = { childId: 'c1', overrides: [] } as unknown as ChildTransitionWarnings;
    const api = {
      setOverride: vi.fn(async () => updated),
      clearOverride: vi.fn(async () => undefined),
      ...apiOverrides,
    } as {
      setOverride: ReturnType<typeof vi.fn>;
      clearOverride: ReturnType<typeof vi.fn>;
    };
    const calendars = {
      listOccurrencesInRange: vi.fn(async () => [
        occurrence('football', 'Football'),
        occurrence('football', 'Football'),
        occurrence('swim', 'Swimming'),
        occurrence('bag', 'Pack your bag', { kind: 'Task', assignedTo: 'c1' }),
        occurrence('sibling', 'Sibling chore', { kind: 'Task', assignedTo: 'c2' }),
        occurrence('bed', 'Brush teeth', {
          kind: 'Task',
          assignedTo: 'c1',
          subtaskId: 's1',
          parentTitle: 'Go to bed',
        }),
      ]),
    };
    await TestBed.configureTestingModule({
      imports: [WarningExceptions],
      providers: [
        { provide: TransitionWarningsService, useValue: api },
        { provide: CalendarsService, useValue: calendars },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(WarningExceptions);
    fixture.componentRef.setInput('childId', 'c1');
    fixture.componentRef.setInput('childName', 'Emil');
    fixture.componentRef.setInput('overrides', overrides);
    const saved = vi.fn();
    const removed = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.removed.subscribe(removed);
    await settle(fixture);
    return {
      fixture,
      element: fixture.nativeElement as HTMLElement,
      api,
      calendars,
      saved,
      removed,
    };
  }

  function button(element: HTMLElement, text: string): HTMLButtonElement {
    return [...element.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === text,
    ) as HTMLButtonElement;
  }

  it('lists the exceptions with their own times or "No heads-up"', async () => {
    const { element, calendars } = await setup([
      FOOTBALL,
      { ...FOOTBALL, itemId: 'bag', title: 'Pack your bag', leadMinutes: [] },
    ]);

    const rows = [...element.querySelectorAll('li')].map((li) => li.textContent);
    expect(rows[0]).toContain('Football');
    expect(rows[0]).toContain('30 min, 10 min');
    expect(rows[1]).toContain('No heads-up');
    // The child's items are only asked for once "Add exception" opens.
    expect(calendars.listOccurrencesInRange).not.toHaveBeenCalled();
  });

  it('says so when there are none', async () => {
    const { element } = await setup();
    expect(element.textContent).toContain('No exceptions yet.');
  });

  it("offers the next 14 days' events and the child's own tasks, once each, minus existing exceptions", async () => {
    const { fixture, element, calendars } = await setup([FOOTBALL]);

    button(element, 'Add exception').click();
    await settle(fixture);

    expect(calendars.listOccurrencesInRange).toHaveBeenCalledWith('2026-10-13', '2026-10-26');
    const options = [...element.querySelectorAll('option')].map((o) => o.textContent?.trim());
    expect(options).toEqual(['Choose an item…', '📅 Go to bed', '📅 Pack your bag', '📅 Swimming']);
  });

  it('saves an item with its own lead times', async () => {
    const { fixture, element, api, saved } = await setup();
    button(element, 'Add exception').click();
    await settle(fixture);

    const select = element.querySelector('select') as HTMLSelectElement;
    select.value = 'swim';
    select.dispatchEvent(new Event('change'));
    button(element, '30 min').click();
    await settle(fixture);
    button(element, 'Save exception').click();
    await settle(fixture);

    expect(api.setOverride).toHaveBeenCalledWith('c1', 'swim', [30, 10]);
    expect(saved).toHaveBeenCalled();
    expect(element.querySelector('select')).toBeNull();
  });

  it('saves "No heads-up" as an empty list', async () => {
    const { fixture, element, api } = await setup();
    button(element, 'Add exception').click();
    await settle(fixture);

    const select = element.querySelector('select') as HTMLSelectElement;
    select.value = 'bag';
    select.dispatchEvent(new Event('change'));
    (element.querySelector('button[role="switch"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(element.querySelector('app-lead-chips')).toBeNull();
    button(element, 'Save exception').click();
    await settle(fixture);

    expect(api.setOverride).toHaveBeenCalledWith('c1', 'bag', []);
  });

  it('explains the cap when the server answers too_many_warning_overrides', async () => {
    const { fixture, element, api } = await setup();
    api.setOverride.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { code: 'too_many_warning_overrides' } }),
    );
    button(element, 'Add exception').click();
    await settle(fixture);
    const select = element.querySelector('select') as HTMLSelectElement;
    select.value = 'swim';
    select.dispatchEvent(new Event('change'));
    await settle(fixture);
    button(element, 'Save exception').click();
    await settle(fixture);

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'at most 100 exceptions',
    );
  });

  it('removes an exception', async () => {
    const { fixture, element, api, removed } = await setup([FOOTBALL]);

    (
      element.querySelector('[aria-label="Remove the exception for Football"]') as HTMLButtonElement
    ).click();
    await settle(fixture);

    expect(api.clearOverride).toHaveBeenCalledWith('c1', 'football');
    expect(removed).toHaveBeenCalledWith('football');
  });

  describe('the save and remove actions per child', () => {
    const genericError = 'Couldn’t save the exception. Try again.';
    const tooMany = 'at most 100 exceptions';

    // One deferred setOverride / clearOverride per child, so a test finishes each child's request alone.
    async function setupPerChild(overrides: ItemWarningOverrideDetail[] = []) {
      const pending = new Map<string, { resolve: () => void; reject: (reason: unknown) => void }>();
      const deferred = (childId: string) =>
        new Promise<never>((resolve, reject) => {
          pending.set(childId, { resolve: resolve as () => void, reject });
        });
      const result = await setup(overrides, {
        setOverride: (childId: string) => deferred(childId),
        clearOverride: (childId: string) => deferred(childId),
      });
      const { fixture, element } = result;

      async function switchTo(childId: string) {
        fixture.componentRef.setInput('childId', childId);
        await settle(fixture);
      }

      async function save() {
        if (!element.querySelector('select')) {
          button(element, 'Add exception').click();
          await settle(fixture);
        }
        const select = element.querySelector('select') as HTMLSelectElement;
        select.value = 'swim';
        select.dispatchEvent(new Event('change'));
        await settle(fixture);
        button(element, 'Save exception').click();
        await settle(fixture);
      }

      async function fail(childId: string, code?: string) {
        pending
          .get(childId)!
          .reject(
            code ? new HttpErrorResponse({ status: 409, error: { code } }) : new Error('boom'),
          );
        await settle(fixture);
      }

      return { ...result, switchTo, save, fail, pending };
    }

    it('shows no error for the new child when the failure came before the switch', async () => {
      const { element, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('c1');
      expect(element.textContent).toContain(genericError);

      await switchTo('c2');

      expect(element.textContent).not.toContain(genericError);
    });

    it('shows no error for the new child when the first child’s save fails after the switch', async () => {
      const { element, switchTo, save, fail } = await setupPerChild();

      await save();
      await switchTo('c2');
      await fail('c1', 'too_many_warning_overrides');

      expect(element.textContent).not.toContain(tooMany);
      expect(element.textContent).not.toContain(genericError);
    });

    it('keeps the first child’s error off the second child’s page until the second fails, and shows it again on return', async () => {
      const { element, switchTo, save, fail } = await setupPerChild();

      await save();
      await fail('c1', 'too_many_warning_overrides');
      await switchTo('c2');
      expect(element.textContent).not.toContain(tooMany);

      await save();
      await fail('c2');
      expect(element.textContent).toContain(genericError);
      expect(element.textContent).not.toContain(tooMany);

      await switchTo('c1');
      expect(element.textContent).toContain(tooMany);
    });

    it('keeps the second child’s Save enabled while the first child’s save is pending', async () => {
      const { element, switchTo, save } = await setupPerChild();

      await save();
      expect(button(element, 'Save exception').disabled).toBe(true);

      await switchTo('c2');
      expect(button(element, 'Save exception').disabled).toBe(false);
    });

    it('leaves the second child’s open form and emits nothing when the first child’s save succeeds late', async () => {
      const { fixture, element, switchTo, save, pending, saved } = await setupPerChild();

      await save();
      await switchTo('c2');
      pending.get('c1')!.resolve();
      await settle(fixture);

      expect(element.querySelector('select')).not.toBeNull();
      expect(saved).not.toHaveBeenCalled();
    });

    it('shows no remove error for the new child when the first child’s remove fails after the switch', async () => {
      const { fixture, element, switchTo, fail } = await setupPerChild([FOOTBALL]);

      (
        element.querySelector(
          '[aria-label="Remove the exception for Football"]',
        ) as HTMLButtonElement
      ).click();
      await settle(fixture);
      await switchTo('c2');
      await fail('c1');

      expect(element.textContent).not.toContain(genericError);
    });

    it('does not emit removed when the first child’s remove succeeds after the switch', async () => {
      const { fixture, element, switchTo, pending, removed } = await setupPerChild([FOOTBALL]);

      (
        element.querySelector(
          '[aria-label="Remove the exception for Football"]',
        ) as HTMLButtonElement
      ).click();
      await settle(fixture);
      await switchTo('c2');
      pending.get('c1')!.resolve();
      await settle(fixture);

      expect(removed).not.toHaveBeenCalled();
    });
  });
});
