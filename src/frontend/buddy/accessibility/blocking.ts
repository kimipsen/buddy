// The screens the accessibility check fails on (issue #380). Data only and import-free: the unit
// spec, the reporter and `gate.ts` (plain Node) all read it.
//
// A screen goes in here once it has no errors in any of its four variants (desktop and phone,
// light and dark); from then on an error on it fails the check. Use the screen's name without
// variant (`guardian-calendar`, `overlay-task-picker`, `keycloak-login`), as in screens.ts; a name
// that is no screen is reported, so a typo or a renamed screen cannot silently stop blocking.
// `'all'` blocks on every screen, for when none has errors left. "To judge" findings never fail
// the check.
//
// See docs/frontend/accessibility.md#blocking.
import type { Blocking } from './report.ts';

// Every screen is clean: two identical full runs (CI runs 53205662375 and 53206972775, on commit
// e616e12a) had 0 errors on all 236 screen variants.
export const BLOCKING: Blocking = 'all';
