import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  linkedSignal,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { CalendarsService } from '../../../core/calendars.service';
import { toIsoDateInTimeZone } from '../../../core/date-utils';
import {
  hasBoard,
  isBoardChanged,
  isConcurrencyConflict,
  isStale,
  todaysTaskCards,
} from '../../../core/first-then';
import {
  FirstThenAction,
  FirstThenService,
  GuardianFirstThen as GuardianFirstThenView,
} from '../../../core/first-then.service';
import { ChildSummary, GuardiansService } from '../../../core/guardians.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { pollWhileOpen } from '../../../core/visible-poll';
import { Card } from '../../../shared/card/card';
import { LateFailures } from '../../../shared/late-failures/late-failures';
import { LateFailuresBanner } from '../../../shared/late-failures/late-failures-banner';
import { LoadingSpinner } from '../../../shared/loading-spinner/loading-spinner';
import { Page } from '../../../shared/page/page';
import { BoardDraft, FirstThenBoardForm } from './board-form/board-form';
import { Icon } from '../../../shared/icon/icon';

export const GUARDIAN_FIRST_THEN_POLL_MS = 60_000;

/**
 * The guardian's First – Then page (docs/backend/analysis/first-then-board.md, Question 7): the
 * child selector, the current board as the child sees it with Mark done / Undo / End, and the
 * "New board" form. Polls while open, so a child's tick shows within a minute.
 */
@Component({
  selector: 'app-guardian-first-then',
  imports: [
    Icon,
    Card,
    FirstThenBoardForm,
    FormsModule,
    LateFailuresBanner,
    LoadingSpinner,
    Page,
    TranslatePipe,
  ],
  providers: [LateFailures],
  templateUrl: './first-then.html',
})
export class GuardianFirstThen implements OnInit, OnDestroy {
  private readonly guardians = inject(GuardiansService);
  private readonly firstThen = inject(FirstThenService);
  private readonly calendars = inject(CalendarsService);
  private readonly lateFailures = inject(LateFailures);

  private readonly form = viewChild(FirstThenBoardForm);

  protected readonly children = resource({ loader: () => this.guardians.listMyChildren() });
  protected readonly childList = computed((): ChildSummary[] =>
    this.children.hasValue() ? this.children.value() : [],
  );
  protected readonly selectedChildId = linkedSignal(() => this.childList()[0]?.id);
  private readonly selectedChild = computed(() =>
    this.childList().find((c) => c.id === this.selectedChildId()),
  );
  protected readonly selectedChildName = computed(() => this.selectedChild()?.name.givenName ?? '');

  protected readonly view = resource({
    params: () => this.selectedChildId(),
    loader: ({ params }) => this.firstThen.getBoard(params),
  });
  // The last board loaded for the selected child. A failed poll keeps it on screen (and keeps its
  // revision for the next write) instead of dropping to an error; switching child clears it.
  protected readonly shown = linkedSignal<
    { childId: string | undefined; value: GuardianFirstThenView | undefined },
    GuardianFirstThenView | undefined
  >({
    source: () => ({
      childId: this.selectedChildId(),
      value: this.view.hasValue() ? this.view.value() : undefined,
    }),
    computation: (source, previous) =>
      source.value ??
      (previous && previous.source.childId === source.childId ? previous.value : undefined),
  });
  protected readonly board = computed(() => {
    const board = this.shown()?.board;
    return hasBoard(board) ? board : null;
  });
  protected readonly revision = computed(() => this.shown()?.board.revision ?? 0);
  // "From yesterday" by the child's clock, as the child's pages decide it.
  protected readonly isFromYesterday = computed(() => {
    const board = this.board();
    const timeZone = this.selectedChild()?.timeZoneId;
    return (
      !!board && !!timeZone && isStale(board, toIsoDateInTimeZone(new Date(), timeZone), timeZone)
    );
  });

  // Today's open tasks for the child, as First suggestions. A failure only loses the suggestions.
  protected readonly todaysTasks = resource({
    params: () => this.selectedChildId(),
    loader: async ({ params }) => {
      try {
        return todaysTaskCards(await this.calendars.listTodayOccurrences(), params);
      } catch {
        return [];
      }
    },
  });

  // Outcome and busy state belong to the child the write was for, so a request that finishes after
  // a switch reports under its own child instead of the one on screen.
  private readonly outcomes = signal<
    ReadonlyMap<string, { error: string | null; changed: boolean }>
  >(new Map());
  private readonly busyChildren = signal<ReadonlySet<string>>(new Set());
  // The board being saved for each child, while its request runs.
  private readonly savingDrafts = new Map<string, BoardDraft>();
  private readonly selectedOutcome = computed(() => {
    const childId = this.selectedChildId();
    return childId ? this.outcomes().get(childId) : undefined;
  });
  protected readonly busy = computed(() => {
    const childId = this.selectedChildId();
    return !!childId && this.busyChildren().has(childId);
  });
  protected readonly error = computed(() => this.selectedOutcome()?.error ?? null);
  protected readonly changed = computed(() => this.selectedOutcome()?.changed ?? false);

  private stopPolling: (() => void) | undefined;

  ngOnInit(): void {
    this.stopPolling = pollWhileOpen(() => this.view.reload(), GUARDIAN_FIRST_THEN_POLL_MS);
  }

  ngOnDestroy(): void {
    this.stopPolling?.();
  }

  protected selectChild(childId: string): void {
    this.selectedChildId.set(childId);
  }

  protected markDone(): Promise<void> {
    return this.act('first/complete');
  }

  protected undo(): Promise<void> {
    return this.act('first/reopen');
  }

  protected end(): Promise<void> {
    return this.act('end');
  }

  protected async setBoard(draft: BoardDraft): Promise<void> {
    const childId = this.selectedChildId();

    if (!childId) {
      return;
    }

    await this.run(
      childId,
      'firstThen.guardian.saveError',
      'firstThen.guardian.lateSaveError',
      async () => {
        this.savingDrafts.set(childId, draft);
        try {
          await this.firstThen.setBoard(childId, { revision: this.revision(), ...draft });
        } finally {
          this.savingDrafts.delete(childId);
        }
        // The form is shared by every child. After a switch it starts over only if it still holds the
        // saved board, so that board isn't offered to the other child, but new typing is kept. A board
        // still being saved for another child also stays, so it isn't lost if that save fails.
        const form = this.form();
        const neededByOther = [...this.savingDrafts.values()].some((other) => form?.holds(other));
        if (!neededByOther && (this.selectedChildId() === childId || form?.holds(draft))) {
          form?.reset();
        }
      },
    );
  }

  private async act(action: FirstThenAction): Promise<void> {
    const childId = this.selectedChildId();
    const board = this.board();

    if (!childId || !board) {
      return;
    }

    await this.run(
      childId,
      'firstThen.guardian.actionError',
      'firstThen.guardian.lateActionError',
      () => this.firstThen.act(childId, action, board.revision).then(() => undefined),
    );
  }

  // Every write reloads the board afterwards, so the page always shows the server's version and
  // who changed it. A stale revision shows the current board with a note instead of an error.
  private async run(
    childId: string,
    errorKey: string,
    lateKey: string,
    work: () => Promise<void>,
  ): Promise<void> {
    if (this.busyChildren().has(childId)) {
      return;
    }

    this.busyChildren.update((busy) => new Set(busy).add(childId));
    this.setOutcome(childId, { error: null, changed: false });

    try {
      await work();
    } catch (error) {
      if (isBoardChanged(error) || isConcurrencyConflict(error)) {
        this.setOutcome(childId, { error: null, changed: true });
      } else {
        this.setOutcome(childId, { error: errorKey, changed: false });
        // The outcome above is only seen when this child is selected again; name the failure now.
        // A board that changed is a note, not an error, so it is never reported.
        if (this.selectedChildId() !== childId) {
          this.lateFailures.report(childId, lateKey);
        }
      }
    } finally {
      this.busyChildren.update((busy) => {
        const next = new Set(busy);
        next.delete(childId);
        return next;
      });
      this.view.reload();
    }
  }

  private setOutcome(childId: string, outcome: { error: string | null; changed: boolean }): void {
    this.outcomes.update((outcomes) => new Map(outcomes).set(childId, outcome));
  }
}
