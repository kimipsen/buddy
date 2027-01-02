# Automatic accessibility check — implementation plan

Status: Implemented, with the local acceptance run against the real stack still open (issue
[#379](https://github.com/kimipsen/buddy/issues/379); see `TODO.md`). Frontend, CI and
docs only: no backend, API contract, feature flag, i18n string or Keycloak realm change. The check
lives in [`src/frontend/buddy/accessibility/`](../../../src/frontend/buddy/accessibility), with
`playwright.a11y.config.ts`, `playwright.a11y-selftest.config.ts`, the `test:a11y` tasks in
`taskfile.dist.yml` and
[`.github/workflows/accessibility.yml`](../../../.github/workflows/accessibility.yml). How to run it
and what it found: [accessibility.md](../accessibility.md). Fixing the findings is
[#380](https://github.com/kimipsen/buddy/issues/380).

Status after #380: the 199 errors are fixed and the check now fails on an error on any screen
(`BLOCKING = 'all'` in `accessibility/blocking.ts`, see [Blocking](../accessibility.md#blocking)).
The 616 findings that are left are "to judge" and are explained in
[accessibility.md](../accessibility.md#to-judge). The decision below that findings never fail the run
holds for "to judge"; an error on a screen that is listed fails it.

## Goal

As the maintainer, I want every screen of Buddy checked for accessibility problems with demo data, on
every pull request, so that I know how many problems there are (starting with the ones WebAIM's WAVE
reports, such as colour contrast) and new ones don't go unnoticed.

## What happens today

- `angular.configs.templateAccessibility` in `eslint.config.js` lints the templates. It can't see
  colour contrast, the dark theme or the composed page.
- [`screenshots/pages.ts`](../../../src/frontend/buddy/screenshots/pages.ts) lists the 49 pages and
  [`screenshots/demo-family.ts`](../../../src/frontend/buddy/screenshots/demo-family.ts) seeds the
  demo family they are shown with; `screenshot-coverage.spec.ts` keeps the list complete.
- Nothing opens the pages to check them, and nobody has counted the problems.

## Decisions

**Decision: axe-core through `@axe-core/playwright`, driven from the screenshot harness.**

The check reuses `SCREENSHOT_PAGES` and the demo seed, so a page added there is included without
touching the check, and it sees exactly what the documentation screenshots see. The page-opening
code moved out of `screenshots/capture.spec.ts` into `screenshots/open-page.ts` so both use the same
sign-in, clock and runtime-config setup. Rejected: a separate page list (drifts), and Pa11y or
Lighthouse (another engine and config for the same rules).

**Decision: its own Playwright config, apart from the e2e suite.**

`playwright.a11y.config.ts` has `testDir: './accessibility'`, so `npx playwright test --list` with
the default config lists no `accessibility/` test and `task test:e2e` never runs it. It has two
projects (`desktop` 1280x800, `phone` an iPhone 15 profile emulated in Chromium) and starts the API
on the demo clock (`Demo__Now`) and the dev server itself, as `playwright.screenshots.config.ts`
does. One worker, because the screens share one demo family and the API's rate limits.

**Decision: four variants per screen: light and dark, on desktop and phone. English only.**

The test sets the app's theme in `localStorage` and `colorScheme`, and the check verifies the variant
on the page (the `dark` class on `<html>`) so a "dark" result is never a second light one. Keycloak is
the exception: Buddy's login theme has no dark styles, so its two themes give the same result. Transitions and animations are switched off while axe runs, or it reads
colours mid-fade.

**Decision: WCAG 2.0, 2.1 and 2.2 level A and AA rules are errors; the rest is "to judge".**

The tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa` count as errors, contrast included.
axe's `best-practice` rules and every `incomplete` result are reported separately as to judge, the
counterpart of WAVE's alerts. The classification is in
[`report.ts`](../../../src/frontend/buddy/accessibility/report.ts), a module with no Playwright or
Node imports, so it has a Vitest spec (`src/app/accessibility-report.spec.ts`).

**Decision: overlays and Keycloak screens are data, like pages.**

Menus, dialogs and pickers aren't in a page's first render. `accessibility/overlays.ts` lists them
with the steps that open them per viewport (a role and an accessible name to click, or a value to
type). A step only opens things: a name that reads as confirm, save, delete or submit needs an
explicit reason, so the check leaves the demo family as it found it. `npm run a11y:overlay-check`
(part of `task test:frontend`) checks the list against the components that use `role="dialog"`,
`aria-haspopup` or `<app-backdrop>`, so a new overlay can't be forgotten. Each overlay names the
panel it opens: the check fails when that doesn't appear, and runs axe on the panel alone, because
the page behind it is already a screen of its own. The Keycloak screens (sign in, register, reset
password) are reached from the app's sign-in page; a screen the realm has switched off is skipped with
its reason (`EXPECTED_SKIPS` in `screens.ts`). Nothing else is ever skipped: a page without demo data
fails.

**Decision: findings never fail the run; a gap does.**

A screen that can't be opened or checked (a refused URL, a `waitFor` text that never shows, a 429 or
5xx while loading, a wrong theme or viewport, a missing overlay trigger, an axe call that throws)
fails its test, and the reporter lists screens that have no result as "missing". So nothing is
mistaken for a pass. Findings are attached as JSON and summed up by `reporter.ts`; the workflow is
not a required status until #380 has fixed the backlog (done; it is still not a required status
in the branch protection, only the run itself fails on an error).

**Decision: grouped report, JSON, CSV and markdown.**

The same finding (rule, element, classification) on several screens is one row listing its screens.
`report.md` is appended to the GitHub job summary; the three files are uploaded as the `a11y-report`
artifact. Locally they land in `src/frontend/buddy/test-results/a11y/`.

**Decision: four shards in CI, merged afterwards.**

61 screens (49 pages, 9 overlays, 3 Keycloak screens) in four variants is the longest run of the
repo's frontend checks. The `check` job runs `--shard=N/4` with the `blob` reporter on four runners,
each with its own stack; `report` merges the blobs with
`playwright merge-reports --reporter ./accessibility/reporter.ts`; `selftest` needs no stack. The aim
was 15 minutes at most; the first run (2027-01-01) took 5 to 6 minutes per shard and under 7 in all.
The merge runs with `A11Y_FULL_RUN=1`, so the screens of a lost shard are listed as missing.

**Decision: the check tests itself.**

`npm run a11y:selftest` runs small fixture pages through the same code: an input without a label and
text with too little contrast are reported as errors, a clean page has no findings, every gap above
fails, and the configured tags include `target-size` (WCAG 2.2). It needs no stack.

**Decision: a hand-check guide for WAVE, not WAVE's API.**

[accessibility.md](../accessibility.md) explains how to use the free WAVE browser extension on the
local demo app, also behind the login, and how WAVE's errors, contrast errors and alerts map to the
check's errors and to judge. WAVE's paid API and a self-hosted WAVE are out of scope.

## Out of scope

- Fixing the findings (done in [#380](https://github.com/kimipsen/buddy/issues/380)).
- Email templates, printed pages and screen reader testing.
- Other languages than English.

## Estimate

|                  |                                                                                                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Complexity       | Medium -- frontend and CI only; a shared page-opening module, a pure report module with a unit spec, overlay and Keycloak handling, a self-test suite, a sharded workflow and the docs |
| Single developer | 4-6 days, plus a day for the first CI runs and the sharding                                                                                                                            |
| AI agent         | 6-8 hours, plus about 2 hours of human review (the overlay steps, the workflow and a first run against the real stack)                                                                 |

## Verification

- `task test:a11y:selftest` and `npm run a11y:selftest`: the self-tests pass.
- `task test:frontend`: includes the report spec and the overlay check.
- `task test:a11y` against the real stack exits 0 with findings present, writes the three report files
  and skips only `keycloak-register` and `keycloak-reset-password`.
- `npx playwright test --list` (default config) lists no `accessibility/` test, and
  `task docs:screenshots` leaves `docs/screenshots` unchanged.
