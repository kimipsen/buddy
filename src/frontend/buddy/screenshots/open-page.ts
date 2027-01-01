import type { BrowserContext, Page } from '@playwright/test';

import { DEMO_NOW, KEYCLOAK_URL, TIME_ZONE, browserTokenSet, demoDate } from './demo-family';
import { type DemoFamily, type ScreenshotPage } from './pages';

// Shared by the screenshot capture and the accessibility checks, so both open a page the same way.

// Route rewrites every page load needs. Call once per browser context, before the first goto.
export async function prepareContext(context: BrowserContext): Promise<void> {
  // The checked-in runtime-config.json points the browser at Keycloak on localhost:9080, which
  // inside the devcontainer isn't the Keycloak the API trusts. Rewrite it per request rather than
  // on disk, so a parallel e2e run or dev server is never affected.
  await context.route('**/config/runtime-config.json', async (route) => {
    const response = await route.fetch();
    const config = await response.json();
    config.keycloak.authority = KEYCLOAK_URL;
    await route.fulfill({ response, json: config });
  });

  // Mealie mints a new random API token every seed, and the admin page shows its last four
  // characters, so guardian-admin would change on every run. Pin the hint in the response.
  await context.route('**/mealplans/children/*/mealie', async (route) => {
    if (route.request().method() !== 'GET') {
      return route.continue();
    }
    const response = await route.fetch();
    if (!response.ok()) {
      return route.fulfill({ response });
    }
    const view = await response.json();
    await route.fulfill({ response, json: { ...view, tokenLast4: 'demo' } });
  });
}

// Signs in as the entry's user, sets the demo clock and localStorage, and goes to the page.
// `fixedClock: false` skips the demo clock (the Keycloak tests run against the real one).
export async function openPage(
  page: Page,
  entry: ScreenshotPage,
  demo: DemoFamily,
  { fixedClock = true }: { fixedClock?: boolean } = {},
): Promise<void> {
  const path = entry.path ? entry.path(demo) : entry.route;

  if (entry.as !== 'anonymous') {
    const user = entry.as === 'guardian' ? demo.guardian : demo.child;
    const tokens = await browserTokenSet(user.username, user.password);
    await page.addInitScript(
      (value) => window.sessionStorage.setItem('buddy_keycloak_tokens', value),
      JSON.stringify(tokens),
    );
  }

  // Every page runs at the demo clock, so what it shows never depends on the day it was captured.
  // The access token's expiry is checked against the browser clock, and the demo day lies in the
  // past, so the token never looks expired.
  const fixedTime = demoInstant(entry.clock);
  if (fixedClock) {
    await page.clock.setFixedTime(fixedTime);
  }

  if (entry.localStorage) {
    const nowMs = fixedTime.getTime();
    await page.addInitScript(
      (entries) => {
        for (const [key, value] of Object.entries(entries)) {
          window.localStorage.setItem(key, value);
        }
      },
      entry.localStorage(nowMs, demoDate(fixedTime)),
    );
  }

  await page.goto(path!);
}

// The demo day at `clock` ('HH:mm') in the demo family's time zone, or the demo "now" itself
// without one.
function demoInstant(clock?: string): Date {
  if (!clock) {
    return DEMO_NOW;
  }

  const [hour, minute] = clock.split(':').map(Number);
  const [year, month, day] = demoDate(DEMO_NOW).split('-').map(Number);
  // The wall-clock time read as UTC, corrected by the zone's offset from UTC at that moment. The
  // offset is read again at the corrected instant, in case a daylight-saving change lies between.
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const first = wall - zoneOffsetMs(wall);
  return new Date(wall - zoneOffsetMs(first));
}

// How far the demo time zone's wall clock is ahead of UTC at `instantMs`.
function zoneOffsetMs(instantMs: number): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(instantMs)
      .map((part) => [part.type, part.value]),
  );
  const wall = Date.UTC(
    +parts['year'],
    +parts['month'] - 1,
    +parts['day'],
    +parts['hour'],
    +parts['minute'],
  );
  return wall - Math.floor(instantMs / 60_000) * 60_000;
}
