import { expect, test } from '@playwright/test';

import { THEME_STORAGE_KEY } from '../src/app/core/theme-storage';
import { prepareContext } from '../screenshots/open-page';
import type { DemoFamily } from '../screenshots/pages';
import type { OverlayViewport } from './overlays';
import { FINDINGS_ATTACHMENT, SCREEN_ANNOTATION } from './report';
import {
  KEYCLOAK_LINKS,
  type Theme,
  openAndCheck,
  openKeycloakSignIn,
  overlaySkipReason,
} from './open-screen';
import { EXPECTED_SKIPS, buildScreens } from './screens';

// One test per screen, theme and project: `<screen> [light]` and `<screen> [dark]`. The test itself
// never asserts on findings: they are attached as JSON and summed up by the reporter (reporter.ts),
// and an error on a screen in blocking.ts fails the run there and in gate.ts. A screen that cannot
// be opened or checked fails, so it never passes with nothing to report.

const demo = JSON.parse(process.env['BUDDY_DEMO_FAMILY'] ?? 'null') as DemoFamily | null;
const THEMES: readonly Theme[] = ['light', 'dark'];

test.beforeAll(() => {
  if (!demo) {
    throw new Error('BUDDY_DEMO_FAMILY is not set; run through playwright.a11y.config.ts');
  }
});

for (const screen of buildScreens()) {
  for (const theme of THEMES) {
    test(`${screen.name} [${theme}]`, async ({ page, context }, testInfo) => {
      const project: OverlayViewport = testInfo.project.name === 'phone' ? 'phone' : 'desktop';

      // First, so even a skipped or failed screen is named in the report.
      testInfo.annotations.push({
        type: SCREEN_ANNOTATION,
        description: JSON.stringify({
          screen: screen.name,
          kind: screen.kind,
          variant: `${project}-${theme}`,
        }),
      });

      const path = screen.page?.path ? screen.page.path(demo!) : screen.page?.route;

      // The seed only warns when it can't make something; here that is a page nobody checked.
      if (path === null) {
        throw new Error(
          `${screen.name}: no demo data to show this page with (see the demo seed warnings)`,
        );
      }

      const overlaySkip = screen.kind === 'overlay' ? overlaySkipReason(screen, project) : null;
      test.skip(overlaySkip !== null, overlaySkip ?? '');

      // The theme the app reads on load (and Keycloak follows the browser's colour scheme).
      await page.emulateMedia({ colorScheme: theme });

      // Keycloak's screens are reached through the app's sign-in page, which needs the same runtime
      // config rewrite.
      await prepareContext(context);

      if (screen.kind !== 'keycloak') {
        await page.addInitScript(
          ([key, value]) => window.localStorage.setItem(key, value),
          [THEME_STORAGE_KEY, theme],
        );
      } else if (screen.keycloak !== undefined && screen.keycloak !== 'login') {
        // The realm may not offer registration or password reset; then the login form has no link
        // to the screen and there is nothing to check.
        await openKeycloakSignIn(page, 15_000);
        const links = await page.locator(KEYCLOAK_LINKS[screen.keycloak]).count();
        const reason = EXPECTED_SKIPS[screen.name];

        if (links === 0 && reason === undefined) {
          throw new Error(`${screen.name}: the login form has no link to it`);
        }

        test.skip(links === 0, reason);
      }

      const { axe } = await openAndCheck(page, screen, { demo: demo!, theme, project });

      // Proof that axe ran: without it "no findings" would mean nothing.
      expect(axe.testEngine?.version, 'axe reported no version').toBeTruthy();

      await testInfo.attach(FINDINGS_ATTACHMENT, {
        body: JSON.stringify(axe),
        contentType: 'application/json',
      });
    });
  }
}
