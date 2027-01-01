# Accessibility check

Buddy should pass WebAIM's [WAVE](https://wave.webaim.org/) accessibility checker. Lint rules
(`angular.configs.templateAccessibility` in `eslint.config.js`) catch simple mistakes in the
templates, but they can't see colour contrast or the composed page. The automatic check described
here opens every screen with demo data in a real browser and reports what
[axe-core](https://github.com/dequelabs/axe-core) finds. Design and decisions:
[analysis/accessibility-check.md](analysis/accessibility-check.md).

## What the check does and does not do

It does:

- open every page in [`screenshots/pages.ts`](../../src/frontend/buddy/screenshots/pages.ts) (49
  today) with the same seeded demo family the [documentation screenshots](../screenshots/README.md)
  use. A page added there is included automatically.
- open the overlays listed in
  [`accessibility/overlays.ts`](../../src/frontend/buddy/accessibility/overlays.ts) (menus, dialogs
  and pickers are not in a page's first render, so axe would never see them otherwise).
- open the Keycloak screens with Buddy's theme ([`themes/buddy/login`](../../themes/buddy/login)):
  sign in, register and reset password. A screen the realm has switched off (the dev realm has no
  registration and no password reset) is skipped, and the report names it and why. The theme has no
  dark styles, so its dark results repeat the light ones.
- check each screen in four variants: light and dark theme, each on desktop (1280x800) and phone
  (iPhone 15 profile). The language is English.
- count the WCAG 2.0, 2.1 and 2.2 level A and AA rules as **errors**, including contrast. axe's
  best-practice rules, and every result axe can't decide (`incomplete`), are reported separately as
  **to judge**, comparable to WAVE's alerts.
- group the same finding on several screens into one row, with the rule, impact, element and a link
  to the rule's explanation.

It does not:

- fail on every finding. Only an error on a screen that is listed as clean fails the check (see
  [Blocking](#blocking)); the other findings are reported. It also fails when a screen can't be
  opened or checked, so a gap is never mistaken for a pass.
- replace a human. Automatic checks find roughly a third of the WCAG problems. Keyboard use, reading
  order, the meaning of alt text and screen reader behaviour need a person. Screen reader testing is
  out of scope.
- cover email templates or printed pages, and it doesn't use WAVE's paid API or a self-hosted WAVE.
- change data. Overlay steps only open things; they never confirm, save, delete or submit.

## Running the check

From the repo root:

```bash
task test:a11y            # every screen, all four variants
task test:a11y:selftest   # the check's own tests; no stack needed
```

`task test:a11y` needs Postgres, Keycloak and Mailpit running (already true in the devcontainer). It
starts the API on the demo clock and the Angular dev server itself, seeds the demo family, then runs
one test per screen, theme and project.

> [!WARNING]
> The check shares ports 4300, 5193 and 7076, the database and Keycloak with the dev servers, the
> e2e tests and `task docs:screenshots`. Only one of them may run at a time. Stop the dev servers
> first (`fuser -k -TERM 4300/tcp 5193/tcp 7076/tcp`).

One screen (the test title is `<screen> [light|dark]`, in the `desktop` and `phone` projects):

```bash
cd src/frontend/buddy
npx playwright test -c playwright.a11y.config.ts -g "guardian-dashboard"
npx playwright test -c playwright.a11y.config.ts -g "guardian-dashboard \[dark\]" --project phone
```

The report lands in `src/frontend/buddy/test-results/a11y/`:

| File           | Content                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| `report.md`    | The grouped report: Errors, To judge, Failed, Skipped and Missing (the same table as the CI job summary) |
| `report.csv`   | One row per grouped finding, for a spreadsheet (the last column holds up to three details)               |
| `report.json`  | The same data, for scripts                                                                               |
| `results.json` | The raw per-screen results; `npm run a11y:report` writes the three reports again from it                 |

A finding carries what axe measured (the contrast ratio, the reason a label fails) as a one-line
detail of at most 240 characters; `report.md` lists it after each table. `A11Y_SCREENSHOTS=1`
saves a screenshot of every checked screen in `test-results/a11y-screenshots/`; the workflow's
`screenshots` input (manual runs) sets it and uploads the images as `a11y-screenshots-<shard>`.

The self-test (`task test:a11y:selftest`, or `npm run a11y:selftest` in `src/frontend/buddy`) proves
the check itself works, without the stack: a deliberate mistake (an input without a label and text
with too little contrast) is reported; a clean page has no findings; a page that can't be opened, a
`waitFor` text that never shows, a 429 or 5xx response, a wrong theme or viewport, a missing overlay
trigger, a trigger that opens nothing and an axe call that throws all fail instead of passing with nothing to report. It also runs
the overlay list check that `task test:frontend` runs.

### In CI

[`.github/workflows/accessibility.yml`](../../.github/workflows/accessibility.yml) runs on pull
requests and pushes to `master` that change `src/frontend/`, `themes/buddy/`,
`.devcontainer/keycloak/` or the workflow itself, and on a manual start. The `check` job runs the
screens in four shards, each on its own runner with its own stack; `report` merges the shard blobs
into one report (job summary plus the `a11y-report` artifact, kept 14 days); `selftest` runs the
self-tests. It is not a required status. It fails when a shard breaks, a screen can't be opened or
an error shows up on a screen that must stay clean.

### Blocking

[`accessibility/blocking.ts`](../../src/frontend/buddy/accessibility/blocking.ts) lists the screens
the check fails on: `'all'`, or the names (without variant) of the screens that have no error left
in any of their four variants. The list starts empty and grows as screens are cleaned up. For a
listed screen:

- an error, in any variant, fails the run. "To judge" findings never do;
- a variant that failed, is missing from the report or was skipped fails it too, except the two
  Keycloak screens the login form has no link to (`keycloak-register`, `keycloak-reset-password`).
  This only applies to a full run; a run narrowed with `--grep` is judged on what it checked;
- a name in the list that is no screen is reported, so a typo or a renamed screen can't quietly
  stop blocking.

The `report` job runs `npm run a11y:gate` after uploading the report, and the reporter returns a
failed status when `task test:a11y` finds the same. Both read the list from `blocking.ts` and print
`Blocking: N clean screens, M failing groups`, then the failing elements with their screens. The
gate also fails, with the reason, when `report.json` is missing, empty, truncated or in an older
shape. To fix a failure, open the screen, run `task test:a11y`, and fix what the report names. The
self-tests in `accessibility/selftest/blocking.spec.ts` cover these rules without a stack.

## Checking a page by hand with WAVE

The automatic check is the baseline. For a page you are changing, or to see what WAVE itself says,
use the free WAVE browser extension ([Chrome](https://chromewebstore.google.com/detail/wave-evaluation-tool/jbbplnpkjmmeebjpijfedlgcdilocofh),
[Firefox](https://addons.mozilla.org/firefox/addon/wave-accessibility-tool/),
[Edge](https://microsoftedge.microsoft.com/addons/detail/wave-evaluation-tool/khapce)). The online
tool at wave.webaim.org can't reach `localhost` or a page behind a sign-in; the extension runs in
your browser, so it can.

1. Start the local app (the `run-buddy` skill: API and `npm start`) and make sure the demo family
   exists. `task test:a11y` and `task docs:screenshots` create it (the seed is in
   [`screenshots/demo-family.ts`](../../src/frontend/buddy/screenshots/demo-family.ts)). The demo
   accounts are `demo.sara` (guardian) and `demo.emil` (child); the password is `DEMO_PASSWORD` in
   that file. The demo data is dated for the demo clock (`Demo__Now`), so pages that depend on
   today's date show less on an API running on the real clock.
2. Open `http://localhost:4300` and sign in. The pages behind the login work because the extension
   reads the page you already have open.
3. Go to the page, put it in the state you want to check (open the menu or dialog first), and click
   the WAVE icon. Use the **Contrast** tab for the contrast view, and switch the light and dark
   theme in the profile menu (guardian) or the child menu to check both.
4. Read the summary panel:
   - **Errors** (red) are definite problems: a missing form label, an empty button or link, a missing
     alt text, a missing document language. They map to the check's **errors**.
   - **Contrast errors** are text or controls below the WCAG contrast ratio (4.5:1 for normal text,
     3:1 for large text and UI components). axe reports the same as `color-contrast`.
   - **Alerts** (yellow) are things to judge: a suspicious alt text, a skipped heading level, a very
     long alt text, redundant links. They map to the check's **to judge**, together with axe's
     best-practice rules and `incomplete` results.
   - **Features**, **Structural elements** and **ARIA** (green, blue, purple) are what is there and
     is fine. Use them to see the heading outline and the landmarks.
5. Click an item in the **Details** tab to jump to the element, and the **i** button for WAVE's
   explanation.

WAVE and axe don't find exactly the same things, so a page can pass one and fail the other. Fix
both.

## Screen checklist

Every screen the automatic check covers, and the variants it is checked in. A tick means the screen is
opened and checked in that variant (not that it has no findings), and a skip is named in the report.
The table is generated from `SCREENSHOT_PAGES`, `OVERLAYS` and `KEYCLOAK_SCREENS`; when a page, an
overlay or a Keycloak screen is added, add its row here too. Nothing checks this table against
`buildScreens()`; the number of screens checked in `report.md` should be four times the rows that
aren't skipped (59 × 4 = 236).

| Screen                                | Route or what opens it                                   | Signed in as | Desktop light | Desktop dark | Phone light | Phone dark |
| ------------------------------------- | -------------------------------------------------------- | ------------ | ------------- | ------------ | ----------- | ---------- |
| `login`                               | `/login`                                                 | anonymous    | ✓             | ✓            | ✓           | ✓          |
| `login-session-expired`               | `/login`                                                 | anonymous    | ✓             | ✓            | ✓           | ✓          |
| `guardian-dashboard`                  | `/guardian`                                              | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-onboarding`                 | `/guardian/onboarding`                                   | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-calendar`                   | `/guardian/calendar`                                     | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-calendar-new`               | `/guardian/calendar/new`                                 | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-task-library`               | `/guardian/task-library`                                 | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-progress`                   | `/guardian/progress`                                     | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-flash-cards`                | `/guardian/flash-cards`                                  | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-mealplan`                   | `/guardian/mealplan`                                     | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-mealplan-ai-assistant`      | `/guardian/mealplan/ai-assistant`                        | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-mealplan-import`            | `/guardian/mealplan/import`                              | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-medicine`                   | `/guardian/medicine`                                     | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-medicine-effects`           | `/guardian/medicine/effects`                             | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-sleep-diary`                | `/guardian/sleep-diary`                                  | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-sleep-diary-print`          | `/guardian/sleep-diary/print/:childId`                   | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-feelings`                   | `/guardian/feelings`                                     | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-visit-summaries`            | `/guardian/visit-summaries`                              | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-visit-summary`              | `/guardian/visit-summaries/:childId/:summaryId`          | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-visit-summary-print`        | `/guardian/visit-summaries/print/:childId/:summaryId`    | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-transition-warnings`        | `/guardian/transition-warnings`                          | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-first-then`                 | `/guardian/first-then`                                   | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-house-rules`                | `/guardian/house-rules`                                  | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-house-rules-print-group`    | `/guardian/house-rules/print/groups/:groupId`            | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-house-rules-print-child`    | `/guardian/house-rules/print/children/:childId`          | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-pickup`                     | `/guardian/pickup`                                       | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-night-duty`                 | `/guardian/night-duty`                                   | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-babysitters`                | `/guardian/babysitters`                                  | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-work-locations`             | `/guardian/work-locations`                               | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-print`                      | `/guardian/print`                                        | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-print-template-editor`      | `/guardian/print/templates/:templateId`                  | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-print-sheet`                | `/guardian/print/sheet/:templateId`                      | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-admin`                      | `/guardian/admin`                                        | guardian     | ✓             | ✓            | ✓           | ✓          |
| `guardian-help`                       | `/guardian/help`                                         | guardian     | ✓             | ✓            | ✓           | ✓          |
| `child-home`                          | `/child`                                                 | child        | ✓             | ✓            | ✓           | ✓          |
| `child-focus`                         | `/child/focus/:itemId`                                   | child        | ✓             | ✓            | ✓           | ✓          |
| `child-timer`                         | `/child/timer`                                           | child        | ✓             | ✓            | ✓           | ✓          |
| `child-homework`                      | `/child/homework`                                        | child        | ✓             | ✓            | ✓           | ✓          |
| `child-flash-cards`                   | `/child/homework/flash-cards`                            | child        | ✓             | ✓            | ✓           | ✓          |
| `child-mealplan`                      | `/child/mealplan`                                        | child        | ✓             | ✓            | ✓           | ✓          |
| `child-calendar`                      | `/child/calendar`                                        | child        | ✓             | ✓            | ✓           | ✓          |
| `child-rules`                         | `/child/rules`                                           | child        | ✓             | ✓            | ✓           | ✓          |
| `child-first-then`                    | `/child/first-then`                                      | child        | ✓             | ✓            | ✓           | ✓          |
| `child-rewards`                       | `/child/rewards`                                         | child        | ✓             | ✓            | ✓           | ✓          |
| `invite-group`                        | `/invite/:token`                                         | anonymous    | ✓             | ✓            | ✓           | ✓          |
| `invite-guardian`                     | `/guardian-invite/:token`                                | anonymous    | ✓             | ✓            | ✓           | ✓          |
| `shared-sleep-diary`                  | `/shared/sleep-diary/:token`                             | anonymous    | ✓             | ✓            | ✓           | ✓          |
| `shared-feelings`                     | `/shared/feelings/:token`                                | anonymous    | ✓             | ✓            | ✓           | ✓          |
| `shared-visit-summary`                | `/shared/visit-summary/:token`                           | anonymous    | ✓             | ✓            | ✓           | ✓          |
| `overlay-guardian-nav-menu`           | `app-nav-menu`, opened on `guardian-dashboard`           | guardian     | ✓             | ✓            | ✓           | ✓          |
| `overlay-guardian-profile-menu`       | `app-profile-menu`, opened on `guardian-dashboard`       | guardian     | ✓             | ✓            | ✓           | ✓          |
| `overlay-child-menu`                  | `app-child-menu`, opened on `child-home`                 | child        | ✓             | ✓            | ✓           | ✓          |
| `overlay-icon-picker`                 | `app-icon-picker`, opened on `guardian-task-library`     | guardian     | ✓             | ✓            | ✓           | ✓          |
| `overlay-house-rule-editor`           | `app-rule-editor`, opened on `guardian-house-rules`      | guardian     | ✓             | ✓            | ✓           | ✓          |
| `overlay-night-duty-edit`             | `app-night-edit-dialog`, opened on `guardian-night-duty` | guardian     | ✓             | ✓            | ✓           | ✓          |
| `overlay-task-picker`                 | `app-task-picker`, opened on `guardian-calendar-new`     | guardian     | ✓             | ✓            | ✓           | ✓          |
| `overlay-meal-picker`                 | `app-meal-picker`, opened on `guardian-mealplan`         | guardian     | ✓             | ✓            | ✓           | ✓          |
| `overlay-delete-account-confirmation` | `app-delete-account`, opened on `guardian-admin`         | guardian     | ✓             | ✓            | ✓           | ✓          |
| `keycloak-login`                      | Keycloak sign-in form                                    | anonymous    | ✓             | ✓            | ✓           | ✓          |
| `keycloak-register`                   | Keycloak registration form                               | anonymous    | skipped       | skipped      | skipped     | skipped    |
| `keycloak-reset-password`             | Keycloak password reset form                             | anonymous    | skipped       | skipped      | skipped     | skipped    |

`keycloak-register` and `keycloak-reset-password` are skipped because the dev realm has
`registrationAllowed=false` and no password reset, so the sign-in form has no link to them. Nothing
else is skipped: a page whose demo data is missing (for example no invitation token could be read from
Mailpit) fails the check.

## Findings

The state on 2027-01-01, from the check's [CI run on pull request #433](https://github.com/kimipsen/buddy/actions/runs/53169054637) (axe-core
4.14.1): 236 screens checked (59 in four variants), 199 errors, 1605 to judge, 8 skipped (the two
Keycloak screens above), none failed or missing. An element that has the same problem on several
screens counts once. Fixing them is [#380](https://github.com/kimipsen/buddy/issues/380); for the state today, run the check.

### Errors

| Rule                                                                                                                                                                          | Impact  | Elements | Screens | Where                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | -------- | ------- | ---------------------------------------------------- |
| [color-contrast](https://dequeuniversity.com/rules/axe/4.14/color-contrast): Elements must meet minimum color contrast ratio thresholds                                       | serious | 178      | 47      | see the [full list](accessibility-findings.md)       |
| [label-content-name-mismatch](https://dequeuniversity.com/rules/axe/4.14/label-content-name-mismatch): Elements must have their visible text as part of their accessible name | serious | 8        | 2       | `guardian-task-library`, `overlay-house-rule-editor` |
| [target-size](https://dequeuniversity.com/rules/axe/4.14/target-size): All touch targets must be 24px large, or leave sufficient space                                        | serious | 7        | 2       | `guardian-dashboard`, `guardian-task-library`        |
| [scrollable-region-focusable](https://dequeuniversity.com/rules/axe/4.14/scrollable-region-focusable): Scrollable region must have keyboard access                            | serious | 6        | 6       | see the [full list](accessibility-findings.md)       |

Every error with its element and screens is in [accessibility-findings.md](accessibility-findings.md).
The screens with the most are `guardian-calendar` (32), `child-calendar` (27), `guardian-task-library` (17), `guardian-dashboard` (13), `guardian-sleep-diary` (12), `guardian-night-duty` (10), `guardian-feelings` (10), `guardian-medicine-effects` (9).

### To judge

| Rule                                                                                                                                                                          | Impact   | Elements | Screens | Where                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- | ------- | ----------------------------------------------------------- |
| [region](https://dequeuniversity.com/rules/axe/4.14/region): All page content should be contained by landmarks                                                                | moderate | 966      | 33      | see the report                                              |
| [color-contrast](https://dequeuniversity.com/rules/axe/4.14/color-contrast): Elements must meet minimum color contrast ratio thresholds                                       | serious  | 424      | 38      | see the report                                              |
| [label-content-name-mismatch](https://dequeuniversity.com/rules/axe/4.14/label-content-name-mismatch): Elements must have their visible text as part of their accessible name | serious  | 203      | 8       | see the report                                              |
| [tabindex](https://dequeuniversity.com/rules/axe/4.14/tabindex): Elements should not have tabindex greater than zero                                                          | serious  | 4        | 1       | `keycloak-login`                                            |
| [aria-valid-attr-value](https://dequeuniversity.com/rules/axe/4.14/aria-valid-attr-value): ARIA attributes must conform to valid values                                       | critical | 2        | 1       | `keycloak-login`                                            |
| [heading-order](https://dequeuniversity.com/rules/axe/4.14/heading-order): Heading levels should only increase by one                                                         | moderate | 2        | 2       | `guardian-house-rules-print-group`, `guardian-task-library` |
| [bypass](https://dequeuniversity.com/rules/axe/4.14/bypass): Page must have means to bypass repeated blocks                                                                   | serious  | 1        | 1       | `guardian-print-sheet`                                      |
| [empty-table-header](https://dequeuniversity.com/rules/axe/4.14/empty-table-header): Table header text should not be empty                                                    | minor    | 1        | 2       | `guardian-mealplan`, `guardian-pickup`                      |
| [landmark-one-main](https://dequeuniversity.com/rules/axe/4.14/landmark-one-main): Document should have one main landmark                                                     | moderate | 1        | 33      | see the report                                              |
| [page-has-heading-one](https://dequeuniversity.com/rules/axe/4.14/page-has-heading-one): Page should contain a level-one heading                                              | moderate | 1        | 3       | `guardian-print-sheet`, `invite-group`, `invite-guardian`   |

Most `region` rows have one cause, the missing `main` landmark (`landmark-one-main`). The elements are
in `report.md` of a run.
