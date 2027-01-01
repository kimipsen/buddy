// The overlays the accessibility check opens on top of a page: menus, dialogs and pickers are not
// in the page's first render, so axe would never see them otherwise.
//
// Data only, with no Playwright import (src/app/accessibility-report.spec.ts and a Node test read
// it). The check turns each step into a click on the element with that role and accessible name.
//
// Overlay steps only OPEN things. They never click confirm, save, delete or submit: the check must
// leave the demo family as it found it. A step whose name matches one of those words needs an
// `allowDestructiveName` saying why it is safe (it opens a confirmation, it doesn't confirm).
//
// overlay-check.test.mjs fails when a component with a dialog, popup or backdrop isn't listed here.

export type OverlayViewport = 'desktop' | 'phone';

export interface OverlayStep {
  // What the step does, for the report and the test title.
  name: string;
  // Role and accessible name (a substring, first match) of the element to click, or to fill when
  // `fill` is given (then the role is `textbox` or `combobox`).
  role: 'button' | 'link' | 'radio' | 'textbox' | 'combobox';
  target: string;
  // Match `target` as the whole accessible name instead of a part of it.
  exact?: true;
  // Text to type into the element instead of clicking it, for a step that needs a value before
  // the overlay opens (a search box).
  fill?: string;
  // Only for a step whose name reads as destructive: why clicking it is still safe.
  allowDestructiveName?: string;
}

export interface OverlaySkip {
  skip: string;
}

export interface Overlay {
  // Unique; also the screen name in the report.
  name: string;
  // The `name` of the SCREENSHOT_PAGES entry it is opened on.
  page: string;
  // What it covers: the component selector or the element that opens.
  covers: string;
  // CSS selector of what opens. It must be hidden before the last step and visible after it, or the
  // screen fails; axe then checks only this part, because the page behind is a screen of its own.
  panel: string;
  // Text the panel shows while it loads; axe waits until it is gone.
  loadingText?: string;
  // Per viewport: the steps that open it, or why it isn't checked there.
  steps: Readonly<Record<OverlayViewport, readonly OverlayStep[] | OverlaySkip>>;
}

function same(steps: readonly OverlayStep[]): Overlay['steps'] {
  return { desktop: steps, phone: steps };
}

export const OVERLAYS: readonly Overlay[] = [
  {
    name: 'overlay-guardian-nav-menu',
    page: 'guardian-dashboard',
    covers: 'app-nav-menu',
    panel: 'app-nav-menu nav',
    steps: same([{ name: 'Open the navigation menu', role: 'button', target: 'Menu' }]),
  },
  {
    name: 'overlay-guardian-profile-menu',
    page: 'guardian-dashboard',
    covers: 'app-profile-menu',
    panel: 'app-profile-menu app-backdrop + div',
    steps: same([{ name: 'Open the account menu', role: 'button', target: 'Open account menu' }]),
  },
  {
    name: 'overlay-child-menu',
    page: 'child-home',
    covers: 'app-child-menu',
    panel: 'app-child-menu app-backdrop + div',
    steps: same([{ name: 'Open the child menu', role: 'button', target: 'Open menu' }]),
  },
  {
    name: 'overlay-icon-picker',
    page: 'guardian-task-library',
    covers: 'app-icon-picker',
    panel: 'app-icon-picker [role="dialog"]',
    steps: same([{ name: 'Open the picture picker', role: 'button', target: 'Pictures' }]),
  },
  {
    name: 'overlay-house-rule-editor',
    page: 'guardian-house-rules',
    covers: 'app-rule-editor',
    panel: 'app-rule-editor [role="dialog"]',
    steps: same([{ name: 'Open the rule editor', role: 'button', target: 'Add rule' }]),
  },
  {
    name: 'overlay-night-duty-edit',
    page: 'guardian-night-duty',
    covers: 'app-night-edit-dialog',
    panel: 'app-night-edit-dialog [role="dialog"]',
    steps: same([{ name: 'Open the night editor', role: 'button', target: 'Change' }]),
  },
  {
    name: 'overlay-task-picker',
    page: 'guardian-calendar-new',
    covers: 'app-task-picker',
    panel: 'app-task-picker app-backdrop + ul',
    steps: same([
      { name: 'Switch the form to a task', role: 'radio', target: 'Task', exact: true },
      { name: 'Choose a task from the library', role: 'button', target: 'From template' },
      { name: 'Open the task picker', role: 'textbox', target: 'No template' },
    ]),
  },
  {
    name: 'overlay-meal-picker',
    page: 'guardian-mealplan',
    covers: 'app-meal-picker',
    panel: 'app-meal-picker app-backdrop + ul',
    steps: same([{ name: 'Open the meal picker', role: 'textbox', target: 'Not planned' }]),
  },
  {
    name: 'overlay-delete-account-confirmation',
    page: 'guardian-admin',
    covers: 'app-delete-account',
    panel: 'app-delete-account [role="dialog"]',
    loadingText: 'Checking what else will be deleted',
    steps: same([
      {
        name: 'Open the delete account confirmation',
        role: 'button',
        target: 'Delete my account',
        allowDestructiveName:
          'Only opens the confirmation dialog; the dialog’s confirm button is never clicked.',
      },
    ]),
  },
];
