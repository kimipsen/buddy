import { Component, computed, effect, inject, input, untracked } from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { type LateFailure, LateFailures } from './late-failures';

interface NamedChild {
  readonly id: string;
  readonly name: { readonly givenName: string };
}

// Page-level list of saves that failed after the guardian had switched to another child.
@Component({
  selector: 'app-late-failures',
  imports: [TranslatePipe],
  templateUrl: './late-failures-banner.html',
})
export class LateFailuresBanner {
  private readonly lateFailures = inject(LateFailures);

  readonly childId = input<string | undefined>();
  readonly children = input<readonly NamedChild[]>([]);

  protected readonly rows = computed(() => {
    const children = this.children();
    return this.lateFailures.entries().map((failure) => ({
      failure,
      name: children.find((c) => c.id === failure.childId)?.name.givenName ?? '',
    }));
  });

  constructor() {
    // Selecting a child again drops the failures that name it, whichever way it was selected.
    effect(() => {
      const id = this.childId();
      if (id !== undefined) {
        untracked(() => this.lateFailures.clearFor(id));
      }
    });
  }

  protected dismiss(failure: LateFailure): void {
    this.lateFailures.dismiss(failure);
  }
}
