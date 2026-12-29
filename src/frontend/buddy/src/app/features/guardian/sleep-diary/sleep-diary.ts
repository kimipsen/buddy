import { Component, computed, inject, linkedSignal, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { firstAndLast } from '../../../core/array-utils';
import { addDaysIso, buildDateRangeIso, todayIsoDate } from '../../../core/date-utils';
import { ChildSummary, GuardiansService } from '../../../core/guardians.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import {
  SleepDiaryEntries,
  SleepDiaryService,
  SleepEntry,
} from '../../../core/sleep-diary.service';
import { HygieneNotes } from './hygiene-notes/hygiene-notes';
import { SleepShareLinks } from './share-links/share-links';
import { SleepEntryForm } from './sleep-entry-form/sleep-entry-form';
import { NightDutyCell, SleepNightDuty } from './sleep-night-duty';
import { SleepHistory } from './sleep-history/sleep-history';
import { ChildResult } from '../../../shared/child-result';
import { LateFailures } from '../../../shared/late-failures/late-failures';
import { LateFailuresBanner } from '../../../shared/late-failures/late-failures-banner';
import { Page } from '../../../shared/page/page';

// The paper form a sleep clinic hands out covers 14 nights; the history pages by the same window.
export const NIGHTS_SHOWN = 14;

interface DiaryRequest {
  childId: string;
  from: string;
  to: string;
}

const EMPTY_DIARY: SleepDiaryEntries = { sleepHygieneNotes: '', entries: [] };

// Guardian-only, like the backend (no child view): log a night, review the last 14, keep the
// diary-wide hygiene notes and hand a read-only link to a clinician.
@Component({
  selector: 'app-guardian-sleep-diary',
  imports: [
    FormsModule,
    HygieneNotes,
    LateFailuresBanner,
    RouterLink,
    SleepEntryForm,
    SleepHistory,
    SleepShareLinks,
    TranslatePipe,
    Page,
  ],
  providers: [LateFailures],
  templateUrl: './sleep-diary.html',
})
export class GuardianSleepDiary {
  private readonly guardians = inject(GuardiansService);
  private readonly sleepDiary = inject(SleepDiaryService);
  private readonly sleepNightDuty = inject(SleepNightDuty);

  protected readonly children = resource({ loader: () => this.guardians.listMyChildren() });
  protected readonly childList = computed((): ChildSummary[] =>
    this.children.hasValue() ? this.children.value() : [],
  );
  protected readonly selectedChildId = linkedSignal(() => this.childList()[0]?.id);

  private readonly today = todayIsoDate();
  // The last night of the shown window, and the night open in the form.
  protected readonly rangeEnd = signal(this.today);
  protected readonly selectedDate = signal(this.today);
  protected readonly days = computed(() =>
    buildDateRangeIso(addDaysIso(this.rangeEnd(), -(NIGHTS_SHOWN - 1)), NIGHTS_SHOWN),
  );
  protected readonly canGoForward = computed(() => this.rangeEnd() < this.today);
  // The print page takes the window on screen as its period.
  protected readonly printQuery = computed(() => {
    const [from, to] = firstAndLast(this.days());
    return { from, to };
  });

  private readonly request = computed(
    (): DiaryRequest | undefined => {
      const childId = this.selectedChildId();
      const [from, to] = firstAndLast(this.days());
      return childId ? { childId, from, to } : undefined;
    },
    // Stryker disable next-line ConditionalExpression: from and to always move together (from is to minus 13), so forcing either clause true changes nothing
    { equal: (a, b) => a?.childId === b?.childId && a?.from === b?.from && a?.to === b?.to },
  );

  protected readonly diary = resource({
    params: () => this.request(),
    loader: ({ params }) => this.sleepDiary.listEntries(params.childId, params.from, params.to),
  });
  protected readonly loaded = computed(() =>
    this.diary.hasValue() ? this.diary.value() : EMPTY_DIARY,
  );
  protected readonly entriesByDate = computed(() => {
    const byDate: Partial<Record<string, SleepEntry>> = {};

    for (const entry of this.loaded().entries) {
      byDate[entry.date] = entry;
    }

    return byDate;
  });
  // Who was on duty each night (GitHub issue #68), read from night duty and never copied into the
  // diary. Night duty freezes past nights, so a later schedule change doesn't rewrite them. null
  // hides the column: the feature is off or night duty can't be read -- the diary never fails
  // because of it.
  private readonly nightDutyData = resource({
    params: () => this.request(),
    loader: ({ params }) => this.sleepNightDuty.load(params.childId, params.from, params.to),
  });
  protected readonly nightDutyByDate = computed(
    (): Partial<Record<string, NightDutyCell>> | null => {
      const data = this.nightDutyData.hasValue() ? this.nightDutyData.value() : null;
      return data ? this.sleepNightDuty.cells(data) : null;
    },
  );
  protected readonly selectedEntry = computed(
    () => this.entriesByDate()[this.selectedDate()] ?? null,
  );

  protected selectChild(childId: string): void {
    this.selectedChildId.set(childId);
  }

  // A date picked in the form outside the window moves the window to end on it, so the form
  // always edits a night whose entry has been loaded.
  protected selectDate(date: string): void {
    this.selectedDate.set(date);
    const [from, to] = firstAndLast(this.days());

    // Stryker disable next-line EqualityOperator: at date === to the window already ends on date, so setting rangeEnd to it changes nothing
    if (date < from || date > to) {
      this.rangeEnd.set(date);
    }
  }

  protected shiftRange(nights: number): void {
    const end = addDaysIso(this.rangeEnd(), nights);
    // Stryker disable next-line EqualityOperator: at end === today both branches give today
    this.rangeEnd.set(end > this.today ? this.today : end);
  }

  protected onSaved({ childId, value: entry }: ChildResult<SleepEntry>): void {
    this.updateLoaded(childId, (diary) => ({
      ...diary,
      entries: [...diary.entries.filter((e) => e.date !== entry.date), entry],
    }));
  }

  protected onCleared({ childId, value: date }: ChildResult<string>): void {
    this.updateLoaded(childId, (diary) => ({
      ...diary,
      entries: diary.entries.filter((e) => e.date !== date),
    }));
  }

  protected onNotesSaved({ childId, value: sleepHygieneNotes }: ChildResult<string>): void {
    this.updateLoaded(childId, (diary) => ({ ...diary, sleepHygieneNotes }));
  }

  // Only for the child still shown, and only once loaded: a save that finishes after the guardian
  // switched child belongs to the other child's diary, and setting the resource mid-load would
  // cancel the load.
  private updateLoaded(
    childId: string,
    change: (diary: SleepDiaryEntries) => SleepDiaryEntries,
  ): void {
    if (this.selectedChildId() === childId && this.diary.hasValue() && !this.diary.isLoading()) {
      this.diary.set(change(this.diary.value()));
    }
  }
}
