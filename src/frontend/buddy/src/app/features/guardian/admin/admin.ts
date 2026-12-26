import {
  ApplicationRef,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { FeaturesService } from '../../../core/features.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AiProviderSettingsComponent } from './ai-provider-settings/ai-provider-settings';
import { DeleteAccount } from './delete-account/delete-account';
import { DownloadMyData } from './download-my-data/download-my-data';
import { ManageCalendars } from './manage-calendars/manage-calendars';
import { ManageChildren } from './manage-children/manage-children';
import { ManageGroups } from './manage-groups/manage-groups';
import { MealieSettings } from './mealie-settings/mealie-settings';
import { MyProfile } from './my-profile/my-profile';
import { Page } from '../../../shared/page/page';

// Fragments the page scrolls to. The fragment comes from the URL, so only a key listed here is
// ever looked up in the DOM.
const FRAGMENT_TARGETS: Readonly<Record<string, string>> = {
  'manage-calendars': 'manage-calendars',
};

@Component({
  selector: 'app-guardian-admin',
  imports: [
    TranslatePipe,
    MyProfile,
    ManageChildren,
    ManageCalendars,
    ManageGroups,
    AiProviderSettingsComponent,
    MealieSettings,
    DownloadMyData,
    DeleteAccount,
    Page,
  ],
  templateUrl: './admin.html',
})
export class GuardianAdmin implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly appRef = inject(ApplicationRef);
  private readonly fragment = inject(ActivatedRoute).snapshot.fragment;

  protected readonly features = inject(FeaturesService);

  ngOnInit(): void {
    const targetId =
      this.fragment && Object.hasOwn(FRAGMENT_TARGETS, this.fragment)
        ? FRAGMENT_TARGETS[this.fragment]
        : undefined;
    if (targetId) {
      afterNextRender(() => this.scrollToTarget(targetId), { injector: this.injector });
    }
  }

  // Router fragments don't scroll (no withInMemoryScrolling), so scroll and focus the heading
  // here. The sections above load asynchronously and can move the target, so scroll a second time
  // once the app is stable -- unless the user has scrolled away in the meantime.
  private scrollToTarget(id: string): void {
    const target = this.host.nativeElement.querySelector<HTMLElement>(`#${id}`);
    if (!target) {
      return;
    }

    target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });

    const baseline = window.scrollY;
    void this.appRef.whenStable().then(() => {
      if (target.isConnected && window.scrollY === baseline) {
        target.scrollIntoView({ block: 'start' });
      }
    });
  }
}
