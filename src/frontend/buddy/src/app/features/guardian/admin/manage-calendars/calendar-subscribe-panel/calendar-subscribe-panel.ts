import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, resource, signal } from '@angular/core';

import {
  CalendarsService,
  CalendarSummary,
  IcalFeedKind,
} from '../../../../../core/calendars.service';
import { TranslatePipe } from '../../../../../core/i18n/translate.pipe';
import { TranslationService } from '../../../../../core/i18n/translation.service';
import { createAction } from '../../../../../shared/action-state/action-state';
import { IcalSubscribeLinks } from '../../../../../shared/ical-subscribe-links/ical-subscribe-links';
import {
  SegmentedControl,
  SegmentedControlOption,
} from '../../../../../shared/segmented-control/segmented-control';

const KIND_LABELS: Record<IcalFeedKind, string> = {
  Everything: 'calendar.subscribe.kind.everything',
  MineAndUnassigned: 'calendar.subscribe.kind.mineAndUnassigned',
};

const KIND_DESCRIPTIONS: Record<IcalFeedKind, string> = {
  Everything: 'calendar.subscribe.kindDescription.everything',
  MineAndUnassigned: 'calendar.subscribe.kindDescription.mineAndUnassigned',
};

// The subscription panel of one viewable calendar (panel only: the host owns the toggle and
// renders this only while open, so the plaintext URL is dropped when the host closes it). Every
// member can subscribe, but only an owner may pick the full feed; Contributors and Viewers get
// "mine + unassigned" only. The token list shows exactly what the service returns.
@Component({
  selector: 'app-calendar-subscribe-panel',
  imports: [DatePipe, TranslatePipe, IcalSubscribeLinks, SegmentedControl],
  templateUrl: './calendar-subscribe-panel.html',
})
export class CalendarSubscribePanel {
  private readonly calendars = inject(CalendarsService);
  private readonly translation = inject(TranslationService);

  readonly calendar = input.required<CalendarSummary>();

  protected readonly kindLabels = KIND_LABELS;
  protected readonly kindDescriptions = KIND_DESCRIPTIONS;
  protected readonly isOwner = computed(() => this.calendar().role === 'Owner');

  protected readonly kind = signal<IcalFeedKind>('Everything');
  protected readonly effectiveKind = computed<IcalFeedKind>(() =>
    this.isOwner() ? this.kind() : 'MineAndUnassigned',
  );
  protected readonly kindOptions = computed((): SegmentedControlOption<IcalFeedKind>[] =>
    (Object.keys(KIND_LABELS) as IcalFeedKind[]).map((value) => ({
      value,
      label: this.translation.translate(KIND_LABELS[value]),
    })),
  );

  protected readonly tokens = resource({
    params: () => this.calendar().id,
    loader: ({ params }) => this.calendars.listIcalTokens(params),
  });

  protected readonly creating = createAction();
  protected readonly revoking = createAction<string>();
  // The plaintext URL only exists right after creation.
  protected readonly newUrl = signal<string | null>(null);
  protected readonly copied = linkedSignal<string | null, boolean>({
    source: () => this.newUrl(),
    computation: () => false,
  });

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
