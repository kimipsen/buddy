import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';

import { TranslatePipe } from '../../../../../core/i18n/translate.pipe';
import { regimenMedicines } from '../../../../../core/medicine-effects';
import { MedicineEffectNote, MedicinesService } from '../../../../../core/medicines.service';
import { LateFailures } from '../../../../../shared/late-failures/late-failures';
import { Toggle } from '../../../../../shared/toggle/toggle';

// One switch per medicine in the summary's notes, to leave e.g. vitamin D out of the dose periods
// and the doctor visit summary (docs/backend/analysis/medicine-effect-inclusion.md). Listed from the
// notes, not the schedules, so a stopped medicine that still shapes old periods is there too.
@Component({
  selector: 'app-effect-inclusion',
  imports: [Toggle, TranslatePipe],
  templateUrl: './effect-inclusion.html',
})
export class EffectInclusion {
  private readonly medicines = inject(MedicinesService);
  private readonly lateFailures = inject(LateFailures);
  // The page tears this component down on a child switch while childId still reads the old child,
  // so a failure after destroy is late even though childId() never changed.
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  readonly childId = input.required<string>();
  readonly notes = input.required<MedicineEffectNote[]>();
  // After a save, so the page reloads the notes (and with them the periods).
  readonly changed = output();

  protected readonly items = computed(() => regimenMedicines(this.notes()));
  protected readonly savingId = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  protected async setIncluded(medicineId: string, included: boolean): Promise<void> {
    const childId = this.childId();
    this.savingId.set(medicineId);
    this.error.set(null);
    this.lateFailures.dismiss({ childId, messageKey: 'medicine.effects.inclusion.lateSaveError' });

    try {
      await this.medicines.setEffectInclusion(childId, medicineId, included);
      this.changed.emit();
    } catch {
      if (this.destroyed || this.childId() !== childId) {
        this.lateFailures.report(childId, 'medicine.effects.inclusion.lateSaveError');
      } else {
        this.error.set('medicine.effects.inclusion.saveError');
      }
    } finally {
      this.savingId.set(null);
    }
  }
}
