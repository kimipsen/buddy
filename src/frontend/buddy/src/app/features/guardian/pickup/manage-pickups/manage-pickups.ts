import { Component, computed, inject, linkedSignal, resource, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { FeaturesService } from '../../../../core/features.service';
import { firstAndLast } from '../../../../core/array-utils';
import { BabysittersService, ChildBabysitter } from '../../../../core/babysitters.service';
import { parseIsoDate, toIsoDate, todayIsoDate } from '../../../../core/date-utils';
import {
  ChildSummary,
  GuardianSummary,
  GuardiansService,
} from '../../../../core/guardians.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../../core/i18n/translation.service';
import {
  AssignPickupRequest,
  PickupOccurrence,
  PickupSlot,
  PickupsService,
} from '../../../../core/pickups.service';
import { ActionState, createAction } from '../../../../shared/action-state/action-state';
import { PickupCell } from '../pickup-cell/pickup-cell';
import { Card } from '../../../../shared/card/card';

const SLOT_LABELS: Record<PickupSlot, string> = {
  DropOff: 'pickup.slots.dropOff',
  PickUp: 'pickup.slots.pickUp',
};

const SLOTS: PickupSlot[] = ['DropOff', 'PickUp'];
const DAYS_AHEAD = 7;

type EntriesByKey = Partial<Record<string, PickupOccurrence>>;

// What the grid shows for the selected child: who can be assigned, and the week's occurrences.
interface ChildSchedule {
  childGuardians: GuardianSummary[];
  childBabysitters: ChildBabysitter[];
  entriesByKey: EntriesByKey;
}

interface ScheduleRequest {
  childId: string;
  from: string;
  to: string;
}

const EMPTY_SCHEDULE: ChildSchedule = {
  childGuardians: [],
  childBabysitters: [],
  entriesByKey: {},
};

interface WeekDay {
  date: string;
  label: string;
}

function buildWeek(anchorIsoDate: string, locale: string): WeekDay[] {
  const anchor = parseIsoDate(anchorIsoDate);

  return Array.from({ length: DAYS_AHEAD }, (_, offset) => {
    const date = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + offset);

    return {
      date: toIsoDate(date),
      label: date.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' }),
    };
  });
}

@Component({
  selector: 'app-manage-pickups',
  imports: [FormsModule, NgTemplateOutlet, PickupCell, TranslatePipe, Card],
  templateUrl: './manage-pickups.html',
})
export class ManagePickups {
  private readonly features = inject(FeaturesService);

  private readonly babysitters = inject(BabysittersService);
  private readonly guardians = inject(GuardiansService);
  private readonly pickups = inject(PickupsService);
  private readonly translation = inject(TranslationService);

  protected readonly slots = SLOTS;
  protected readonly slotLabels = SLOT_LABELS;
  // The first day shown; starts today and moves a week at a time so later weeks can be planned.
  protected readonly anchorDate = signal(todayIsoDate());
  protected readonly week = computed(() =>
    buildWeek(this.anchorDate(), this.translation.language()),
  );

  protected readonly children = resource({
    loader: () => this.guardians.listMyChildren(),
  });
  protected readonly childList = computed((): ChildSummary[] =>
    this.children.hasValue() ? this.children.value() : [],
  );
  // The first child until the guardian picks another.
  protected readonly selectedChildId = linkedSignal(() => this.childList()[0]?.id);

  protected readonly siblings = computed((): ChildSummary[] =>
    this.childList().filter((child) => child.id !== this.selectedChildId()),
  );

  // Ids are `${childId}|${date}|${slot}`, so a save only ever shows against its own child.
  protected readonly saving = createAction<string>();
  protected readonly childSaveState = computed((): ActionState<string> => {
    const state = this.saving.state();
    return state.status === 'idle' || state.id.startsWith(`${this.selectedChildId()}|`)
      ? state
      : { status: 'idle' };
  });

  // What the schedule is fetched for. Compared by value, so relabelling week() (a language switch)
  // doesn't refetch; a save compares it by identity to tell whether its child and week still show.
  private readonly request = computed(
    (): ScheduleRequest | undefined => {
      const childId = this.selectedChildId();

      if (!childId) {
        return undefined;
      }

      const [first, last] = firstAndLast(this.week());
      return { childId, from: first.date, to: last.date };
    },
    {
      equal: (a, b) =>
        a?.childId === b?.childId &&
        // Stryker disable next-line ConditionalExpression: to is from plus 6 days, so forcing the from clause true changes nothing
        a?.from === b?.from &&
        // Stryker disable next-line ConditionalExpression: to is from plus 6 days, so forcing the to clause true changes nothing
        a?.to === b?.to,
    },
  );

  // Switching child cancels the previous child's load, so a slow response can't overwrite the
  // newer selection's data (see selectChildIfPresent in e2e/support/guardian-data.ts). It also
  // drops a save error left over from the previous child.
  protected readonly schedule = resource({
    params: () => this.request(),
    loader: ({ params }) => {
      this.saving.clearError();
      return this.loadSchedule(params.childId, params.from, params.to);
    },
  });
  // Empty while loading or after a failed load, so the grid still renders.
  protected readonly loaded = computed((): ChildSchedule =>
    this.schedule.hasValue() ? this.schedule.value() : EMPTY_SCHEDULE,
  );

  protected previousWeek(): void {
    this.shiftWeek(-DAYS_AHEAD);
  }

  protected nextWeek(): void {
    this.shiftWeek(DAYS_AHEAD);
  }

  private shiftWeek(offsetDays: number): void {
    const anchor = parseIsoDate(this.anchorDate());
    const shifted = new Date(
      anchor.getFullYear(),
      anchor.getMonth(),
      anchor.getDate() + offsetDays,
    );
    this.anchorDate.set(toIsoDate(shifted));
  }

  protected key(date: string, slot: PickupSlot): string {
    return `${date}|${slot}`;
  }

  protected saveId(date: string, slot: PickupSlot): string {
    return `${this.selectedChildId()}|${this.key(date, slot)}`;
  }

  protected occurrenceFor(date: string, slot: PickupSlot): PickupOccurrence | null {
    return this.loaded().entriesByKey[this.key(date, slot)] ?? null;
  }

  protected async onAssign(
    date: string,
    slot: PickupSlot,
    request: AssignPickupRequest,
  ): Promise<void> {
    const shown = this.request();

    if (!shown) {
      return;
    }

    const key = this.key(date, slot);

    await this.saving.run(
      `${shown.childId}|${key}`,
      async () => {
        const occurrence = await this.pickups.assignPickup(shown.childId, date, slot, request);
        this.updateEntries(shown, (current) => ({ ...current, [key]: occurrence }));
      },
      'pickup.assign.updateError',
    );
  }

  protected async onClear(date: string, slot: PickupSlot): Promise<void> {
    const shown = this.request();

    if (!shown) {
      return;
    }

    const key = this.key(date, slot);

    await this.saving.run(
      `${shown.childId}|${key}`,
      async () => {
        await this.pickups.clearPickup(shown.childId, date, slot);
        this.updateEntries(shown, (current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
      },
      'pickup.assign.updateError',
    );
  }

  // Applies a save's result only if the grid still shows the child and week it was made for, and
  // that schedule has loaded: setting the resource mid-load would cancel the load.
  private updateEntries(
    shown: ScheduleRequest,
    change: (current: EntriesByKey) => EntriesByKey,
  ): void {
    const schedule = this.schedule;

    if (this.request() === shown && schedule.hasValue() && !schedule.isLoading()) {
      const current = schedule.value();
      schedule.set({ ...current, entriesByKey: change(current.entriesByKey) });
    }
  }

  private async loadSchedule(childId: string, from: string, to: string): Promise<ChildSchedule> {
    const [childGuardians, childBabysitters, occurrences] = await Promise.all([
      this.guardians.listChildGuardians(childId),
      // Best effort: without babysitters the grid still works, only the babysitter picker is empty.
      // With the feature off the route isn't mapped, so there is nothing to ask for.
      this.features.enabled('babysitters')
        ? this.babysitters.listForChild(childId).catch((): ChildBabysitter[] => [])
        : Promise.resolve([]),
      this.pickups.listSchedule(childId, from, to),
    ]);

    const entriesByKey: EntriesByKey = {};

    for (const occurrence of occurrences) {
      entriesByKey[this.key(occurrence.date, occurrence.slot)] = occurrence;
    }

    return { childGuardians, childBabysitters, entriesByKey };
  }
}
