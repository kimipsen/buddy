// Opens one screen of the accessibility check (a page, an overlay on a page, or a Keycloak screen)
// and checks it with axe. Throws on any gap, so a screen that could not be shown properly fails
// instead of passing with nothing to report.
//
// Playwright code, so it is not imported by the unit spec. It is a module, not a spec, because
// the self-tests and the per-screen spec (check.spec.ts) share it.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Page, Response } from '@playwright/test';

import { KEYCLOAK_URL } from '../screenshots/demo-family';
import { openPage } from '../screenshots/open-page';
import type { DemoFamily } from '../screenshots/pages';
import { type Analyze, checkPageWithResults } from './check';
import type { Overlay, OverlayStep, OverlayViewport } from './overlays';
import type { AxeResults, Finding } from './report';
import type { Screen } from './screens';

export type Theme = 'light' | 'dark';

export interface OpenAndCheckOptions {
  // The seeded demo family; needed by pages whose route depends on it or that sign in.
  demo: DemoFamily;
  // The theme the test set up (`buddy_theme_mode` and `colorScheme`); verified on the page.
  theme: Theme;
  // The Playwright project: the viewport width must be the one the project stands for.
  project: OverlayViewport;
  // Only the self-tests inject this.
  analyze?: Analyze;
  // Where a screenshot of the checked screen goes. Without it, the directory is picked up from
  // A11Y_SCREENSHOTS (see screenshotDir); a screenshot is only taken when that says so.
  screenshotDir?: string | null;
  // Per wait (the waitFor text, a spinner, an overlay trigger). Defaults to 15 s.
  timeout?: number;
}

export interface OpenAndCheckResult {
  findings: Finding[];
  axe: AxeResults;
}

const DEFAULT_TIMEOUT = 15_000;
export const SCREENSHOT_DIR = 'test-results/a11y-screenshots';
// The phone project is an iPhone 15 (393 px wide), the desktop one 1280 px. A width between
// means the project's device profile was lost.
const PHONE_MAX_WIDTH = 600;
const DESKTOP_MIN_WIDTH = 1024;

// A11Y_SCREENSHOTS=1 (the workflow's `screenshots` input) saves a picture of every checked
// screen, so a finding can be judged by eye. Off by default: the images are large.
export function screenshotDir(env: NodeJS.ProcessEnv = process.env): string | null {
  return env['A11Y_SCREENSHOTS'] === '1' ? SCREENSHOT_DIR : null;
}

// `<screen>-<project>-<theme>.png`, with nothing but letters, digits, dots and dashes in it.
export function screenshotFile(
  screen: Pick<Screen, 'name'>,
  project: string,
  theme: Theme,
): string {
  return `${`${screen.name}-${project}-${theme}`.replace(/[^A-Za-z0-9.-]+/g, '-')}.png`;
}

// Steps whose accessible name reads as destructive need `allowDestructiveName`, checked by the
// unit spec; here a step only ever opens something.
export function overlaySteps(screen: Screen, project: OverlayViewport): readonly OverlayStep[] {
  const steps = screen.overlay?.steps[project];

  if (steps === undefined) {
    return [];
  }

  if ('skip' in steps) {
    throw new Error(`${screen.name} is not checked on ${project}: ${steps.skip}`);
  }

  return steps;
}

// Why an overlay is not checked in this viewport, or null when it is. The per-screen spec turns a
// reason into a skip; openAndCheck itself throws on one.
export function overlaySkipReason(screen: Screen, project: OverlayViewport): string | null {
  const steps = screen.overlay?.steps[project];

  return steps !== undefined && 'skip' in steps ? steps.skip : null;
}

// Opens the app's sign-in page, clicks its sign-in button and waits for Keycloak's sign-in form.
// Exported so the per-screen spec can look for the registration and reset links before deciding to
// skip a screen the realm doesn't offer.
export async function openKeycloakSignIn(page: Page, timeout: number): Promise<void> {
  // Anonymous, at the real clock: Keycloak's own pages are not the app's and know nothing of the
  // demo day.
  await page.goto('/login');
  await page.getByRole('button', { name: /sign in/i }).click({ timeout });
  await page.waitForURL((url) => url.origin === new URL(KEYCLOAK_URL).origin, { timeout });
  // The sign-in form itself, before any link is looked up on it.
  await page.locator('#username, input[name="username"]').first().waitFor({ timeout });
}

export const KEYCLOAK_LINKS = {
  register: 'a[href*="registration"]',
  'reset-password': 'a[href*="reset-credentials"]',
} as const;

async function openKeycloakScreen(page: Page, screen: Screen, timeout: number): Promise<void> {
  await openKeycloakSignIn(page, timeout);

  if (screen.keycloak === undefined || screen.keycloak === 'login') {
    return;
  }

  await page.locator(KEYCLOAK_LINKS[screen.keycloak]).first().click({ timeout });
  await page.waitForLoadState('load');
}

async function runOverlayStep(page: Page, step: OverlayStep, timeout: number): Promise<void> {
  // Never a disabled one: a past day's field, say, comes first but can't open anything.
  const element = page
    .getByRole(step.role, { name: step.target, exact: step.exact ?? false, disabled: false })
    .first();

  try {
    await element.waitFor({ state: 'visible', timeout });
  } catch (error) {
    throw new Error(`overlay step "${step.name}": no visible ${step.role} named "${step.target}"`, {
      cause: error,
    });
  }

  if (step.fill !== undefined) {
    await element.fill(step.fill, { timeout });
  } else {
    await element.click({ timeout });
  }
}

// Runs the steps and returns the selector of what they opened. The panel has to appear because of
// the last step: a click that opens nothing would otherwise pass as a checked overlay.
async function openOverlay(
  page: Page,
  overlay: Overlay,
  steps: readonly OverlayStep[],
  timeout: number,
): Promise<string> {
  const panel = page.locator(overlay.panel).filter({ visible: true });

  for (const [index, step] of steps.entries()) {
    if (index === steps.length - 1 && (await panel.count()) > 0) {
      throw new Error(`${overlay.name}: "${overlay.panel}" is visible before it is opened`);
    }

    await runOverlayStep(page, step, timeout);
  }

  try {
    await panel.first().waitFor({ state: 'visible', timeout });
  } catch (error) {
    throw new Error(`${overlay.name}: the steps did not open "${overlay.panel}"`, { cause: error });
  }

  // `networkidle` can't be used here: it stays reached until the next navigation.
  if (overlay.loadingText !== undefined) {
    await panel.getByText(overlay.loadingText).waitFor({ state: 'detached', timeout });
  }

  await leaveHover(page);

  return overlay.panel;
}

// The click that opened the overlay leaves the pointer where it was, often on an item of the panel
// that opened under it, and axe would read that item's hover colours. The bottom-right corner is
// clear of the panels (they open from the top or are centred, over a backdrop).
async function leaveHover(page: Page): Promise<void> {
  const size = page.viewportSize();

  if (size !== null) {
    await page.mouse.move(size.width - 1, size.height - 1);
  }
}

// The variant the test asked for has to be the one on screen, or the "dark" result would be a
// second light one. App pages carry the theme as a `dark` class on <html>. Buddy's Keycloak theme
// has no dark styles, so there only the browser's colour scheme can be verified and both results
// describe the same light page.
export async function verifyVariant(
  page: Page,
  screen: Pick<Screen, 'kind' | 'name'>,
  theme: Theme,
  project: OverlayViewport,
): Promise<string[]> {
  const problems: string[] = [];
  const wantDark = theme === 'dark';

  const state = await page.evaluate(() => ({
    width: window.innerWidth,
    htmlDark: document.documentElement.classList.contains('dark'),
    mediaDark: window.matchMedia('(prefers-color-scheme: dark)').matches,
  }));

  if (screen.kind === 'keycloak') {
    if (state.mediaDark !== wantDark) {
      problems.push(
        `${screen.name}: wanted the ${theme} theme but prefers-color-scheme dark is ${state.mediaDark}`,
      );
    }
  } else if (state.htmlDark !== wantDark) {
    problems.push(
      `${screen.name}: wanted the ${theme} theme but the dark class on <html> is ${state.htmlDark}`,
    );
  }

  if (project === 'phone' ? state.width > PHONE_MAX_WIDTH : state.width < DESKTOP_MIN_WIDTH) {
    problems.push(`${screen.name}: viewport is ${state.width} px wide, not a ${project} width`);
  }

  return problems;
}

export async function openAndCheck(
  page: Page,
  screen: Screen,
  options: OpenAndCheckOptions,
): Promise<OpenAndCheckResult> {
  const timeout = options.timeout ?? DEFAULT_TIMEOUT;
  const serverErrors: string[] = [];
  const onResponse = (response: Response): void => {
    const status = response.status();

    if (status >= 500 || status === 429) {
      serverErrors.push(`${status} ${response.request().method()} ${response.url()}`);
    }
  };

  // Listening from the start: a 429 while loading means the screen showed an error state, and
  // its findings would be about that state.
  page.on('response', onResponse);

  try {
    // Resolved first, so a skipped viewport throws before anything is opened.
    const steps = overlaySteps(screen, options.project);

    if (screen.kind === 'keycloak') {
      await openKeycloakScreen(page, screen, timeout);
    } else {
      if (!screen.page) {
        throw new Error(`${screen.name} has no page to open`);
      }

      await openPage(page, screen.page, options.demo);
    }

    await page.waitForLoadState('networkidle', { timeout });

    const waitFor = screen.page?.waitFor;

    if (waitFor && screen.kind !== 'keycloak') {
      // Some pages render a table and a phone list and hide one with CSS, so the first match in
      // the DOM can be the hidden copy.
      await page
        .getByText(waitFor)
        .filter({ visible: true })
        .first()
        .waitFor({ state: 'visible', timeout });
    }

    await page.locator('app-loading-spinner').first().waitFor({ state: 'detached', timeout });

    const include = screen.overlay
      ? await openOverlay(page, screen.overlay, steps, timeout)
      : undefined;

    const { findings, axe } = await checkPageWithResults(page, {
      analyze: options.analyze,
      include,
    });

    const directory = options.screenshotDir === undefined ? screenshotDir() : options.screenshotDir;

    if (directory !== null) {
      mkdirSync(directory, { recursive: true });
      // An overlay is fixed to the viewport, so only a page is taken whole.
      await page.screenshot({
        path: join(directory, screenshotFile(screen, options.project, options.theme)),
        fullPage: screen.overlay === undefined,
      });
    }

    const problems = [
      ...(await verifyVariant(page, screen, options.theme, options.project)),
      ...serverErrors.map((error) => `${screen.name}: server error while loading: ${error}`),
    ];

    if (problems.length > 0) {
      throw new Error(problems.join('\n'));
    }

    return { findings, axe };
  } finally {
    page.off('response', onResponse);
  }
}
