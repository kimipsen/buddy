import {
  Component,
  ElementRef,
  HostListener,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, RouterLink, RouterOutlet } from '@angular/router';

import { FeaturesService } from '../../../core/features.service';
import { HelpTopic } from '../../../core/help/help-topic';
import { findHelpTopic } from '../../../core/help/help-topics';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { HelpPanel } from './help-panel/help-panel';
import { NavMenu } from './nav-menu/nav-menu';
import { ProfileMenu } from './profile-menu/profile-menu';
import { TabBar } from './tab-bar/tab-bar';

@Component({
  selector: 'app-guardian-shell',
  imports: [RouterOutlet, RouterLink, NavMenu, ProfileMenu, TranslatePipe, HelpPanel, TabBar],
  templateUrl: './guardian-shell.html',
})
export class GuardianShell {
  private readonly features = inject(FeaturesService);

  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly helpTrigger = viewChild<ElementRef<HTMLButtonElement>>('helpTrigger');
  private readonly helpRegion = viewChild<ElementRef<HTMLElement>>('helpRegion');

  protected readonly helpPanelId = 'page-help';
  // The current page's topic, from its route's `data.helpTopic`. Pages without one get no button.
  protected readonly helpTopic = signal<HelpTopic | undefined>(undefined);
  // Stryker disable next-line BooleanLiteral: onActivate() sets helpOpen before anything that reads it renders; all readers sit behind helpTopic(), which is undefined until then
  protected readonly helpOpen = signal(false);
  // The phone tab bar, except on pages whose route sets `data.hideTabBar` (the guided first-login
  // setup, which walks the guardian through its own steps).
  // Stryker disable next-line BooleanLiteral: onActivate() always overwrites showTabBar from the route data before the tab bar is shown or hidden for good
  protected readonly showTabBar = signal(true);

  // Runs whenever the outlet shows another page: pick up its topic and fold away the previous
  // page's help.
  protected onActivate(): void {
    let page = this.route.firstChild;
    while (page?.firstChild) {
      page = page.firstChild;
    }

    this.helpOpen.set(false);
    this.showTabBar.set(!page?.snapshot.data['hideTabBar']);
    // No ? button at all while help is turned off for this installation.
    this.helpTopic.set(
      this.features.enabled('help') ? findHelpTopic(page?.snapshot.data['helpTopic']) : undefined,
    );
  }

  // The header is sticky, so "?" can be pressed far down a long page while the panel opens at the
  // top, under the header: bring it into view. At the top of the page this is a no-op, since the
  // root's scroll-padding-top (styles.css) keeps the panel clear of the header.
  protected toggleHelp(): void {
    this.helpOpen.update((open) => !open);

    // Stryker disable next-line ConditionalExpression: after closing, @if (helpOpen()) has removed #helpRegion, so the afterNextRender callback finds no region and does nothing either way
    if (this.helpOpen()) {
      afterNextRender(() => this.helpRegion()?.nativeElement.scrollIntoView({ block: 'start' }), {
        injector: this.injector,
      });
    }
  }

  // Close and hand focus back to the toggle, since a focused control inside the panel is about to
  // be removed from the DOM.
  protected closeHelp(): void {
    this.helpOpen.set(false);
    this.helpTrigger()?.nativeElement.focus();
  }

  // Only while focus is on the help button or inside the panel: Escape elsewhere belongs to
  // whatever has focus there (the profile menu, a page's own dialog).
  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    const focused = document.activeElement;
    const inHelp =
      focused === this.helpTrigger()?.nativeElement ||
      !!this.helpRegion()?.nativeElement.contains(focused);

    if (this.helpOpen() && inHelp) {
      this.closeHelp();
    }
  }
}
