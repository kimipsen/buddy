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
in any of their four variants. It is `'all'` since #380 cleared the last error (two identical full
runs with 0 errors), so every screen blocks. For a listed screen:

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

**Adding a screen.** A page added to `screenshots/pages.ts`, an overlay in `overlays.ts` or a
Keycloak screen is checked, and blocks, with no other change while `BLOCKING` is `'all'`. Add its row
to the [screen checklist](#screen-checklist) and fix what the run reports before merging, because an
error on it fails the check. If a new screen can't be made clean yet, change `BLOCKING` from `'all'`
to the list of the screens that are (their names without variant) and add the new one when it is
clean; the self-test `the real list names only screens` rejects a name that is no screen, and
`the real list is not empty` rejects an empty list. Don't shorten the list to get a run through.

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

The state on 2027-01-01, from the check's [CI run 53205662375](https://github.com/kimipsen/buddy/actions/runs/53205662375)
on the branch of [#380](https://github.com/kimipsen/buddy/issues/380) (axe-core 4.14.1): 236 screens
checked (59 in four variants), **0 errors**, 616 to judge, 8 skipped (the two Keycloak screens
above), none failed or missing. The first full run, on pull request #433, had 199 errors and 1605 to
judge. An element that has the same problem on several screens counts once. Every screen is blocking
(see [Blocking](#blocking)), so an error fails the check from now on. For the state today, run the
check; every finding with its element and screens is in [accessibility-findings.md](accessibility-findings.md).

### To judge

axe can't decide these; a person looks at the screen. None is an error, none fails the check. The
reports (`report.md`, the CI job summary) print the reason axe gave on the line after each table, and
these are the kinds that are left, with what they mean and why they stay.

| Rule                          | Reason axe gives                                                                                      | Count | What it is, and why it stays                                                                                                                                                                                                                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `color-contrast`              | Element content contains only non-text characters                                                     | 222   | Elements whose content is only symbols (icons, emoji, glyphs). Text contrast does not apply to them and axe can't measure a glyph. The contrast that applies is the non-text 3:1 of WCAG 1.4.11; look at the screenshot when an icon is the only carrier of a meaning.                             |
| `label-content-name-mismatch` | Unable to determine if the visible text is part of the accessible name                                | 204   | A control whose visible text axe can't compare with its accessible name (an icon or emoji, or an `aria-label` worded differently from the text). WCAG 2.5.3 is met when the name contains the words a person sees: read the label against the screenshot.                                          |
| `color-contrast`              | Element's background color could not be determined because it is overlapped by another element        | 82    | Another element is stacked over the text (`child-calendar`, `guardian-flash-cards`, `guardian-mealplan`), so axe has no single background to measure. Check the contrast of the text in the screenshot.                                                                                            |
| `color-contrast`              | Element's background color could not be determined because it's partially obscured by another element | 53    | The same, where another element covers the text in part (feelings, visit summary, icon picker).                                                                                                                                                                                                    |
| `color-contrast`              | Element content is too short to determine if it is actual text content                                | 21    | One or two characters (a count, a letter, a bullet). axe skips them on purpose; read their colour in the screenshot.                                                                                                                                                                               |
| `color-contrast`              | Element's background color could not be determined because element contains an image node             | 10    | Text over an image (`guardian-print-sheet`, `guardian-print-template-editor`). The contrast depends on the picture shown, so axe can't measure it.                                                                                                                                                 |
| `color-contrast`              | Element's background color could not be determined because it partially overlaps other elements       | 7     | As overlapped, where the element only partly overlaps another box (`child-calendar`, `guardian-help`, `guardian-medicine-effects`).                                                                                                                                                                |
| `color-contrast`              | Element's background color could not be determined due to a background gradient                       | 3     | Text on a gradient in `child-home`. Check both ends of the gradient in the screenshot.                                                                                                                                                                                                             |
| `color-contrast`              | Element's background color could not be determined due to a pseudo element                            | 1     | A pseudo element sits behind the text on `guardian-sleep-diary`.                                                                                                                                                                                                                                   |
| `landmark-unique`             | The landmark must have a unique aria-label, aria-labelledby, or title                                 | 2     | Two sections of the visit summary report (`guardian-visit-summary`, its print page and `shared-visit-summary`) are landmarks named by `aria-labelledby`, and axe reports that the name isn't unique among the landmarks. Left as is; a reader can still tell the sections apart by their headings. |
| `region`                      | Some page content is not contained by landmarks                                                       | 4     | `keycloak-login` only: the header and the form are outside a landmark, in Keycloak's own `login.ftl`.                                                                                                                                                                                              |
| `tabindex`                    | Element has a tabindex greater than 0                                                                 | 4     | `keycloak-login` only: the user name, password, submit button and the button that shows the password carry `tabindex` 1 to 4 in Keycloak's own `login.ftl`.                                                                                                                                        |
| `aria-valid-attr-value`       | ARIA attribute value is ignored while empty: aria-invalid                                             | 2     | `keycloak-login` only: the two inputs have an empty `aria-invalid`, written by Keycloak's own `login.ftl`. Harmless: an empty value is ignored.                                                                                                                                                    |
| `landmark-one-main`           | Document does not have a main landmark                                                                | 1     | `keycloak-login` only, for the same reason as `region`.                                                                                                                                                                                                                                            |

The four Keycloak kinds (11 findings, all `keycloak-login`) come from the login form of Keycloak's
base theme. Buddy's theme ([`themes/buddy/login`](../../themes/buddy/login)) overrides only
`template.ftl`, where the locale button's `tabindex` was removed. Fixing the rest means copying
`login.ftl` into the theme and keeping it in step with every Keycloak upgrade; it was left as is
because the page is Keycloak's and the findings are to judge, not errors. If it is done later, run
`task test:a11y` with a Keycloak that has the changed theme.
