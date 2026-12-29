import { Injectable, signal } from '@angular/core';

export interface LateFailure {
  readonly childId: string;
  // i18n key whose text has a {name} parameter
  readonly messageKey: string;
}

// Failures of a save that started for one child and failed after another child was selected.
// Component-scoped on purpose: every page lists it in `providers`, so nothing outlives the page.
@Injectable()
export class LateFailures {
  private readonly list = signal<readonly LateFailure[]>([]);

  readonly entries = this.list.asReadonly();

  // One entry per child + message: a repeat is a no-op.
  report(childId: string, messageKey: string): void {
    if (this.list().some((e) => e.childId === childId && e.messageKey === messageKey)) {
      return;
    }
    this.list.update((entries) => [...entries, { childId, messageKey }]);
  }

  dismiss(failure: LateFailure): void {
    this.drop((e) => e.childId === failure.childId && e.messageKey === failure.messageKey);
  }

  clearFor(childId: string | undefined): void {
    if (childId === undefined) {
      return;
    }
    this.drop((e) => e.childId === childId);
  }

  private drop(match: (entry: LateFailure) => boolean): void {
    if (!this.list().some(match)) {
      return;
    }
    this.list.update((entries) => entries.filter((e) => !match(e)));
  }
}
