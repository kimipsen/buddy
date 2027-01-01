// Every screen the accessibility check covers: each documentation page, each overlay opened on a
// page, and the Keycloak screens a user passes through when signing in.
//
// Imports only data modules (no Playwright), so the unit spec can read it.

import { SCREENSHOT_PAGES, ScreenshotPage } from '../screenshots/pages';
import { OVERLAYS, Overlay } from './overlays';

export type ScreenKind = 'page' | 'overlay' | 'keycloak';

export type KeycloakView = 'login' | 'register' | 'reset-password';

export interface Screen {
  // Unique; the `a11y-screen` annotation and the name in the report.
  name: string;
  kind: ScreenKind;
  as: ScreenshotPage['as'];
  page?: ScreenshotPage;
  overlay?: Overlay;
  keycloak?: KeycloakView;
}

// The Keycloak screens, reached from the app's sign-in page. Registration and password reset are
// reached through links on the login form.
export const KEYCLOAK_SCREENS: readonly { name: string; view: KeycloakView }[] = [
  { name: 'keycloak-login', view: 'login' },
  { name: 'keycloak-register', view: 'register' },
  { name: 'keycloak-reset-password', view: 'reset-password' },
];

// `screen (project)` that are expected to be skipped, with the reason. The check's skip must match
// these reasons; any other skip, or a screen here that is no longer skipped, shows up as a change.
export const EXPECTED_SKIPS: Readonly<Record<string, string>> = {
  'keycloak-register (desktop)':
    'The realm has registrationAllowed=false, so the login form has no register link.',
  'keycloak-register (phone)':
    'The realm has registrationAllowed=false, so the login form has no register link.',
  'keycloak-reset-password (desktop)':
    'The realm has no password reset, so the login form has no forgot-password link.',
  'keycloak-reset-password (phone)':
    'The realm has no password reset, so the login form has no forgot-password link.',
};

export function buildScreens(): Screen[] {
  return [
    ...SCREENSHOT_PAGES.map((page): Screen => ({
      name: page.name,
      kind: 'page',
      as: page.as,
      page,
    })),
    ...OVERLAYS.map((overlay): Screen => {
      const page = SCREENSHOT_PAGES.find((candidate) => candidate.name === overlay.page);

      return { name: overlay.name, kind: 'overlay', as: page?.as ?? 'anonymous', page, overlay };
    }),
    ...KEYCLOAK_SCREENS.map((screen): Screen => ({
      name: screen.name,
      kind: 'keycloak',
      as: 'anonymous',
      keycloak: screen.view,
    })),
  ];
}
