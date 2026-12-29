import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { SleepDiaryService } from '../../../../core/sleep-diary.service';
import { ChildResult } from '../../../../shared/child-result';
import { createChildAction } from '../../../../shared/action-state/child-action';
import { LateFailures } from '../../../../shared/late-failures/late-failures';

// The diary-wide "sleep hygiene measures" box -- kept apart from the nightly form so it reads as a
// setting, not a log row (visual-specification.md, worked example).
@Component({
  selector: 'app-hygiene-notes',
  imports: [FormsModule, TranslatePipe],
  templateUrl: './hygiene-notes.html',
})
export class HygieneNotes {
  private readonly sleepDiary = inject(SleepDiaryService);
  private readonly lateFailures = inject(LateFailures);

  readonly childId = input.required<string>();
  readonly notes = input<string>('');
  // True while the page is still loading the stored notes, so a save can't overwrite them unseen.
  readonly locked = input(false);

  readonly saved = output<ChildResult<string>>();

  protected readonly text = linkedSignal(() => this.notes());
  protected readonly changed = computed(() => this.text().trim() !== this.notes());
  protected readonly saving = createChildAction(this.childId);
  // The children whose notes were saved here. A set, because saves for two children can overlap.
  private readonly savedFor = signal<ReadonlySet<string>>(new Set());
  protected readonly justSaved = computed(
    () => this.savedFor().has(this.childId()) && !this.changed(),
  );

  protected async save(): Promise<void> {
    const childId = this.childId();
    const notes = this.text().trim();

    const ok = await this.saving.run(
      true,
      async () => {
        await this.sleepDiary.updateHygieneNotes(childId, notes);
        this.saved.emit({ childId, value: notes });
        this.savedFor.update((children) => new Set(children).add(childId));
      },
      'sleepDiary.hygiene.saveError',
    );

    if (!ok && this.childId() !== childId) {
      this.lateFailures.report(childId, 'sleepDiary.hygiene.lateSaveError');
    }
  }
}
