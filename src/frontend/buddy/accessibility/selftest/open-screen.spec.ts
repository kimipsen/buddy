import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import type { OverlayViewport } from '../overlays';
import {
  SCREENSHOT_DIR,
  openAndCheck,
  overlaySkipReason,
  screenshotDir,
  verifyVariant,
} from '../open-screen';
import {
  BROKEN,
  CLEAN,
  CLEAN_DARK,
  DEAD_TRIGGER,
  DEMO,
  HOVER_OVERLAY,
  ORIGIN,
  SLOW_OVERLAY,
  WITH_OVERLAY,
  overlayScreen,
  pageScreen,
  serve,
} from './fixtures';

// openAndCheck must throw on any gap. Each test breaks one thing on a fixture page and expects
// the rejection, so a check that turns a broken screen into a clean result fails here.

test.use({ baseURL: ORIGIN });

const viewport = (name: string): OverlayViewport => (name === 'phone' ? 'phone' : 'desktop');

function options(projectName: string, extra: Partial<Parameters<typeof openAndCheck>[2]> = {}) {
  return {
    demo: DEMO,
    theme: 'light' as const,
    project: viewport(projectName),
    // Well over 500 ms: that is how long a page must be quiet before it counts as idle.
    timeout: 2_000,
    ...extra,
  };
}

test('a broken page opens and reports its findings without failing', async ({ page }, testInfo) => {
  await serve(page, BROKEN);

  const { findings, axe } = await openAndCheck(
    page,
    pageScreen('/', { waitFor: 'Low contrast text' }),
    options(testInfo.project.name, { timeout: 5_000 }),
  );

  expect(
    findings.filter((finding) => finding.classification === 'error').map((f) => f.rule),
  ).toEqual(expect.arrayContaining(['label', 'color-contrast']));
  expect(axe.testEngine?.version).toBeTruthy();
  expect(axe).not.toHaveProperty('passes');
});

test('a clean page has no findings', async ({ page }, testInfo) => {
  await serve(page, CLEAN);

  const { findings } = await openAndCheck(
    page,
    pageScreen('/'),
    options(testInfo.project.name, { timeout: 5_000 }),
  );

  expect(findings).toEqual([]);
});

test('a refused URL rejects', async ({ page }, testInfo) => {
  await expect(
    openAndCheck(page, pageScreen('http://127.0.0.1:1/'), options(testInfo.project.name)),
  ).rejects.toThrow();
});

test('a waitFor text that never shows rejects', async ({ page }, testInfo) => {
  await serve(page, CLEAN);
  await page.goto('about:blank');

  await expect(
    openAndCheck(
      page,
      pageScreen('/', { waitFor: 'Text that is not on the page' }),
      options(testInfo.project.name),
    ),
  ).rejects.toThrow(/Text that is not on the page/);
});

test('an injected analyze that throws rejects', async ({ page }, testInfo) => {
  await serve(page, CLEAN);

  await expect(
    openAndCheck(
      page,
      pageScreen('/'),
      options(testInfo.project.name, {
        analyze: async () => {
          throw new Error('axe exploded');
        },
      }),
    ),
  ).rejects.toThrow(/axe exploded/);
});

test('a 429 response while loading rejects', async ({ page }, testInfo) => {
  await serve(page, `${CLEAN}<script>fetch('/api/things')</script>`, { '/api/things': 429 });

  await expect(openAndCheck(page, pageScreen('/'), options(testInfo.project.name))).rejects.toThrow(
    /429 GET .*\/api\/things/,
  );
});

test('a 5xx response while loading rejects', async ({ page }, testInfo) => {
  await serve(page, `${CLEAN}<script>fetch('/api/things')</script>`, { '/api/things': 503 });

  await expect(openAndCheck(page, pageScreen('/'), options(testInfo.project.name))).rejects.toThrow(
    /503 GET .*\/api\/things/,
  );
});

test('a wrong theme value rejects, the right one passes', async ({ page }, testInfo) => {
  await serve(page, CLEAN_DARK);

  await expect(
    openAndCheck(page, pageScreen('/'), options(testInfo.project.name, { theme: 'light' })),
  ).rejects.toThrow(/wanted the light theme/);

  await page.unrouteAll();
  await serve(page, CLEAN_DARK);
  await openAndCheck(page, pageScreen('/'), options(testInfo.project.name, { theme: 'dark' }));

  await page.unrouteAll();
  await serve(page, CLEAN);
  await expect(
    openAndCheck(page, pageScreen('/'), options(testInfo.project.name, { theme: 'dark' })),
  ).rejects.toThrow(/wanted the dark theme/);
});

test('the viewport has to match the project', async ({ page }, testInfo) => {
  await serve(page, CLEAN);
  const other: OverlayViewport = viewport(testInfo.project.name) === 'phone' ? 'desktop' : 'phone';

  await expect(
    openAndCheck(page, pageScreen('/'), options(testInfo.project.name, { project: other })),
  ).rejects.toThrow(new RegExp(`not a ${other} width`));
});

test('a Keycloak screen follows the colour scheme, not the dark class', async ({
  page,
}, testInfo) => {
  const screen = { kind: 'keycloak', name: 'keycloak-login' } as const;
  const project = viewport(testInfo.project.name);
  await serve(page, CLEAN_DARK);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${ORIGIN}/`);

  expect(await verifyVariant(page, screen, 'dark', project)).toEqual([]);
  expect(await verifyVariant(page, screen, 'light', project)).toEqual([
    expect.stringContaining('prefers-color-scheme dark is true'),
  ]);
});

test('an overlay is opened by its steps before axe runs', async ({ page }, testInfo) => {
  await serve(page, WITH_OVERLAY);
  const steps = [{ name: 'Open the menu', role: 'button', target: 'Menu' }] as const;
  let sawDialog = false;

  await openAndCheck(
    page,
    overlayScreen('/', { steps: { desktop: steps, phone: steps } }),
    options(testInfo.project.name, {
      analyze: async (target) => {
        sawDialog = await target.getByRole('dialog').isVisible();
        return {};
      },
    }),
  );

  expect(sawDialog).toBe(true);
});

test('a fill step types before the next step clicks', async ({ page }, testInfo) => {
  await serve(page, WITH_OVERLAY);
  const steps = [
    { name: 'Type a search', role: 'textbox', target: 'Search', fill: 'abc' },
    { name: 'Open the dialog', role: 'button', target: 'Open dialog' },
  ] as const;
  let sawDialog = false;

  await openAndCheck(
    page,
    overlayScreen('/', { steps: { desktop: steps, phone: steps } }),
    options(testInfo.project.name, {
      analyze: async (target) => {
        sawDialog = await target.getByRole('dialog').isVisible();
        return {};
      },
    }),
  );

  expect(sawDialog).toBe(true);
});

test('a missing overlay trigger is a failure', async ({ page }, testInfo) => {
  await serve(page, CLEAN);
  const steps = [{ name: 'Open the menu', role: 'button', target: 'Menu' }] as const;

  await expect(
    openAndCheck(
      page,
      overlayScreen('/', { steps: { desktop: steps, phone: steps } }),
      options(testInfo.project.name),
    ),
  ).rejects.toThrow(/no visible button named "Menu"/);
});

test('an overlay skipped in the viewport reports its reason and is not opened', async ({
  page,
}, testInfo) => {
  const steps = [{ name: 'Open the menu', role: 'button', target: 'Menu' }] as const;
  const screen = overlayScreen('/', {
    steps: { desktop: { skip: 'no desktop trigger' }, phone: steps },
  });

  expect(overlaySkipReason(screen, 'desktop')).toBe('no desktop trigger');
  expect(overlaySkipReason(screen, 'phone')).toBeNull();

  if (viewport(testInfo.project.name) === 'desktop') {
    await serve(page, WITH_OVERLAY);
    await expect(openAndCheck(page, screen, options(testInfo.project.name))).rejects.toThrow(
      /no desktop trigger/,
    );
  }
});

const MENU = [{ name: 'Open the menu', role: 'button', target: 'Menu' }] as const;

test('a trigger that opens nothing is a failure', async ({ page }, testInfo) => {
  await serve(page, DEAD_TRIGGER);

  await expect(
    openAndCheck(
      page,
      overlayScreen('/', { steps: { desktop: MENU, phone: MENU } }),
      options(testInfo.project.name),
    ),
  ).rejects.toThrow(/did not open "#dlg"/);
});

test('a panel that is open before its trigger is used is a failure', async ({ page }, testInfo) => {
  await serve(page, WITH_OVERLAY);

  await expect(
    openAndCheck(
      page,
      overlayScreen('/', { panel: 'h1', steps: { desktop: MENU, phone: MENU } }),
      options(testInfo.project.name),
    ),
  ).rejects.toThrow(/visible before it is opened/);
});

test('an overlay is checked once it has loaded, without the page behind it', async ({
  page,
}, testInfo) => {
  await serve(page, SLOW_OVERLAY);

  const { findings } = await openAndCheck(
    page,
    overlayScreen('/', { loadingText: 'Loading things', steps: { desktop: MENU, phone: MENU } }),
    options(testInfo.project.name, { timeout: 5_000 }),
  );
  const rules = findings.map((finding) => finding.rule);

  expect(rules).toContain('label');
  expect(rules).not.toContain('color-contrast');
});

test('no element of the overlay is hovered while axe runs', async ({ page }, testInfo) => {
  await serve(page, HOVER_OVERLAY);
  const steps = [{ name: 'Open the menu', role: 'button', target: 'Menu' }] as const;
  let hovered = true;

  await openAndCheck(
    page,
    overlayScreen('/', { steps: { desktop: steps, phone: steps } }),
    options(testInfo.project.name, {
      analyze: async (target) => {
        hovered = await target.locator('#item').evaluate((item) => item.matches(':hover'));
        return {};
      },
    }),
  );

  expect(hovered).toBe(false);
});

test('a screenshot is taken only when asked for, named after screen, project and theme', async ({
  page,
}, testInfo) => {
  await serve(page, CLEAN);
  const directory = testInfo.outputPath('shots');
  const screen = pageScreen('/', { name: 'guardian dashboard' });

  await openAndCheck(page, screen, options(testInfo.project.name, { screenshotDir: null }));
  expect(existsSync(directory)).toBe(false);

  await openAndCheck(page, screen, options(testInfo.project.name, { screenshotDir: directory }));

  const file = `guardian-dashboard-${viewport(testInfo.project.name)}-light.png`;

  expect(readdirSync(directory)).toEqual([file]);
  expect(statSync(join(directory, file)).size).toBeGreaterThan(0);
});

test('A11Y_SCREENSHOTS=1 turns the screenshots on, anything else leaves them off', () => {
  expect(screenshotDir({ A11Y_SCREENSHOTS: '1' })).toBe(SCREENSHOT_DIR);
  expect(screenshotDir({ A11Y_SCREENSHOTS: '' })).toBeNull();
  expect(screenshotDir({ A11Y_SCREENSHOTS: 'true' })).toBeNull();
  expect(screenshotDir({})).toBeNull();
});
