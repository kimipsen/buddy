import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, resource, signal } from '@angular/core';

import {
  CalendarsService,
  CalendarSummary,
  IcalFeedKind,
} from '../../../../core/calendars.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../../core/i18n/translation.service';
import { createAction } from '../../../../shared/action-state/action-state';
import { IcalSubscribeLinks } from '../../../../shared/ical-subscribe-links/ical-subscribe-links';
import {
  SegmentedControl,
  SegmentedControlOption,
} from '../../../../shared/segmented-control/segmented-control';

const KIND_LABELS: Record<IcalFeedKind, string> = {
  Everything: 'calendar.subscribe.kind.everything',
  MineAndUnassigned: 'calendar.subscribe.kind.mineAndUnassigned',
};

const KIND_DESCRIPTIONS: Record<IcalFeedKind, string> = {
  Everything: 'calendar.subscribe.kindDescription.everything',
  MineAndUnassigned: 'calendar.subscribe.kindDescription.mineAndUnassigned',
};

// The Subscribe action of one viewable calendar, closed by default. Every member can subscribe, but
// only an owner may pick the full feed; Contributors and Viewers get "mine + unassigned" only.
// Fourth copy of the resource + createAction + IcalSubscribeLinks pattern (after PickupIcal,
// MealplanIcal and NightIcal, and the owner panel in manage calendars); deliberately not shared.
@Component({
  selector: 'app-calendar-subscribe',
  imports: [DatePipe, TranslatePipe, IcalSubscribeLinks, SegmentedControl],
  templateUrl: './calendar-subscribe.html',
})
export class CalendarSubscribe {
  private readonly calendars = inject(CalendarsService);
  private readonly translation = inject(TranslationService);

  readonly calendar = input.required<CalendarSummary>();

  protected readonly kindLabels = KIND_LABELS;
  protected readonly kindDescriptions = KIND_DESCRIPTIONS;
  protected readonly open = signal(false);
  protected readonly isOwner = computed(() => this.calendar().role === 'Owner');

  // Members have no picker; the owner's choice falls back to Everything when the panel reopens.
  protected readonly kind = linkedSignal<boolean, IcalFeedKind>({
    source: () => this.open(),
    computation: () => 'Everything',
  });
  protected readonly effectiveKind = computed<IcalFeedKind>(() =>
    this.isOwner() ? this.kind() : 'MineAndUnassigned',
  );
  protected readonly kindOptions = computed((): SegmentedControlOption<IcalFeedKind>[] =>
    (Object.keys(KIND_LABELS) as IcalFeedKind[]).map((value) => ({
      value,
      label: this.translation.translate(KIND_LABELS[value]),
    })),
  );

  // Only loaded while the panel is open.
  protected readonly tokens = resource({
    params: () => (this.open() ? this.calendar().id : undefined),
    loader: ({ params }) => this.calendars.listIcalTokens(params),
  });

  protected readonly creating = createAction();
  protected readonly revoking = createAction<string>();
  // The plaintext URL only exists right after creation; closing the panel drops it.
  protected readonly newUrl = linkedSignal<boolean, string | null>({
    source: () => this.open(),
    computation: () => null,
  });
  protected readonly copied = linkedSignal<string | null, boolean>({
    source: () => this.newUrl(),
    computation: () => false,
  });

  protected toggle(): void {
    this.open.update((value) => !value);
    this.creating.clearError();
    this.revoking.clearError();
  }

  protected async create(): Promise<void> {
    this.newUrl.set(null);

    await this.creating.run(
      true,
      async () => {
        const issued = await this.calendars.createIcalToken(
          this.calendar().id,
          this.effectiveKind(),
        );
        this.newUrl.set(this.calendars.icalFeedUrl(issued.subscriptionPath));
        this.revoking.clearError();
        this.tokens.reload();
      },
      'calendar.subscribe.createError',
    );
  }

  protected async revoke(tokenId: string): Promise<void> {
    await this.revoking.run(
      tokenId,
      async () => {
        try {
          await this.calendars.revokeIcalToken(this.calendar().id, tokenId);
        } finally {
          // A 404 means the token is already gone (or the role was lost): reload either way.
          this.tokens.reload();
        }
      },
      'calendar.subscribe.revokeError',
    );
  }

  protected async copyUrl(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }
}
