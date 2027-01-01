# Frontend documentation

This folder documents the Angular frontend for Buddy.

## Purpose

The frontend is a role-aware single-page app that supports two main user flows:

- guardian flows for creating and managing child accounts, shared calendars, and household coordination
- child flows for seeing a personalized day view and linked guardians

The app authenticates with Keycloak and then calls the Buddy API with the issued access token.

## App shell

The app is bootstrapped in [src/frontend/buddy/src/app/app.config.ts](../../src/frontend/buddy/src/app/app.config.ts). It wires together:

- router configuration
- HTTP client with auth interceptor
- runtime config loader, then the installation's feature flags (`FeaturesService`)
- browser app initialization

Each installation can turn optional features off ([feature flags](../backend/analysis/feature-flags.md)).
`FeaturesService.enabled(name)` reads the flags from `GET /features`. `featureGuard(name)` on every
route of an optional feature redirects to `/` while it is off, and the links, dashboard cards,
child-home sections, onboarding steps, help topics and print row kinds of a disabled feature are
hidden. Specs stub the flags with `provideFeatures(...)` / `disableFeatures(...)` from
`src/testing/features-fixture.ts`.

The top-level route setup is in [src/frontend/buddy/src/app/app.routes.ts](../../src/frontend/buddy/src/app/app.routes.ts). It divides the app into:

- `/login` for unauthenticated users
- `/invite/:token` for viewing and accepting group invitations, including the logged-out preview path
- `/shared/sleep-diary/:token` — the read-only, printable sleep diary a guardian shared with a doctor; no login, the token is the only credential
- `/shared/feelings/:token` — the read-only, printable feelings check-ins (the 14-day grid and every check-in with its words and note) a guardian shared with a doctor; no login, the token is the only credential
- `/shared/visit-summary/:token` — the read-only doctor visit summary report for the period the guardian chose, printable on A4; no login, the token is the only credential
- `/verify-email/:token` for completing email verification, including the logged-out verification path
- `/guardian` for guardian dashboard screens
- `/child` for child-focused screens
- root redirect logic based on resolved role

## Authentication flow

Authentication is centered on the services in [src/frontend/buddy/src/app/core](../../src/frontend/buddy/src/app/core):

- `AuthService` handles the Keycloak authorization code exchange, token refresh, and logout
- `RuntimeConfigService` loads config from `/config/runtime-config.json` (Keycloak and API URLs,
  plus the optional `version` and `repositoryUrl` shown in the profile menu)
- `authGuard` blocks unauthenticated access
- `guardianGroupGuard` and `childGroupGuard` (`group.guard.ts`) run `authGuard` and also require
  the `buddy-guardian` group for `/guardian` and the `buddy-child` group for `/child`; anyone else
  goes to the root
- `roleRedirectGuard` sends users to the correct route after the account role is resolved, and
  signs out an account in neither group to `/login?reason=no-access`

The role is the account's Keycloak group, read from the access token's `groups` claim
(`buddy-guardian` wins for an account in both). See
[src/frontend/buddy/src/app/core/account.service.ts](../../src/frontend/buddy/src/app/core/account.service.ts)
and [keycloak-groups.ts](../../src/frontend/buddy/src/app/core/keycloak-groups.ts). The API
enforces membership of either group too (`403 not_a_buddy_member`), but not which one: a page in
the wrong tree is hidden by the frontend, not by the API.

## Feature layout

The Angular app currently has guardian, child, login, invitation, and email-verification feature areas.

### Guardian feature

The guardian dashboard is implemented in [src/frontend/buddy/src/app/features/guardian](../../src/frontend/buddy/src/app/features/guardian).

Current responsibilities:

- display a dashboard shell
- list linked children
- create child accounts and capture the one-time temporary password, and reset a child's password
  to a new one-time password (shown once, like the first)
- show today's events, tasks, and medicine doses
- manage meals and assign them to shared meal-plan slots
- create, list, and revoke private iCal subscription links for the family's meal plan, with
  one-click `webcal://` and Google Calendar subscribe buttons (also offered for calendar iCal links
  in Manage calendars, where every member of a calendar can subscribe, whatever their role; the
  calendar page only links there)
- start a chat-based AI assistant session to draft meal-plan assignments over a
  date range, optionally limited to rated meals and/or meals served in the last 30/60/90 days,
  then apply or discard the resulting draft
- manage pickup and drop-off assignments for linked children, and subscribe their own calendar
  app to the slots assigned to them
- keep a sleep diary per child (one row per night, diary-wide sleep hygiene notes) and share it
  with a doctor through a revocable, optionally expiring link
- browse day, work-week, rolling-week, and month calendar views and create events/tasks across
  every calendar they can contribute to, personal or group-owned
- set up to three alarms per calendar item with preset chips (`alarm-picker` in the agenda's
  create, edit and schedule-from-template forms); subscribed calendar apps get them as `VALARM`s,
  and agenda rows with alarms show a bell
- create, edit, and archive per-child task templates and their timed subtasks, and schedule them
  onto a calendar from the agenda's create-task form
- manage calendars, groups, children, and the current profile from the admin area
- manage the family's BYOK AI provider settings (add/remove keys, switch the
  active provider, test a connection) from the admin area
- delete a child they alone guard (account and data), and delete their own account after a
  dialog that lists what goes with it: children with no other guardian, and owned groups that
  pass to another member or are deleted
- download everything Buddy holds about them and their children as a JSON file ("Your data" in
  the admin area)
- sign out of the current session

The route definition is in [src/frontend/buddy/src/app/features/guardian/guardian.routes.ts](../../src/frontend/buddy/src/app/features/guardian/guardian.routes.ts).

The guardian routes currently include:

- `/guardian` — dashboard and today's operational summary; a guardian with no groups and no
  children (or with a started guide) is sent to `/guardian/onboarding` instead, and a deferred
  guide shows a "Resume setup" card
- `/guardian/onboarding` — the guided first-login setup: group, children, optional invitations,
  shared calendar, a first routine, a meal plan, summary
  ([design](analysis/guardian-onboarding.md))
- `/guardian/mealplan` — meal library and meal-plan assignment; once the family has connected
  Mealie (the Mealie card on `/guardian/admin`), linked meals show their recipe inline
  (`mealie-recipe-panel`), meals can be linked or added from a Mealie recipe
  (`mealie-recipe-picker`), the week plan can go to a Mealie shopping list (`mealie-shopping`), and
  the header links to the Mealie import
- `/guardian/mealplan/ai-assistant` — chat-based AI assistant for drafting
  meal-plan assignments; before the family's first session it shows what is
  shared with the provider (`AiDataSharingNotice`, also on the settings page)
  and asks a guardian to acknowledge it; the start form's meal filter (rated
  only, served in the last 30/60/90 days) is remembered per device
- `/guardian/mealplan/import` — import older meal plans from a pasted note or
  CSV: preview, per-meal review, import and undo; for a connected family also from Mealie's meal
  plan for a date range (`?source=mealie` opens it there), creating new meals already linked
- `/guardian/medicine` — medicine schedule management
- `/guardian/medicine/effects` — rate a day's medicine effects and side effects, review 14 days at a
  time, and a printable summary grouped by dose period (`core/medicine-effects.ts`), with switches to
  leave medicines such as vitamin D out of it
- `/guardian/pickup` — rolling seven-day pickup and drop-off assignment planner, plus the
  "My pickups in my calendar" iCal subscription card (`PickupIcal`)
- `/guardian/sleep-diary` — log a night, review 14 nights at a time (each logged night with who was
  on duty, from `NightDutyService`, when the night-duty feature is on), hygiene notes and share links
- `/guardian/feelings` — a child's feelings check-ins: the 14-day grid (`shared/feelings-trend`,
  with the night before's sleep and taken doses, each left out when its feature is off; doses at
  the same time share one marker: a guide line and a square per medicine in its own colour) or the
  8-week summary, a day's check-ins with edit/remove (a self-report can't be edited), logging an
  observation now or earlier, reminder times and the faces-only switch, and doctor share links
- `/guardian/visit-summaries` — a child's prepared doctor's visits and the editor for a new one;
  `/guardian/visit-summaries/:childId/:summaryId` shows the report (`shared/visit-summary-report`,
  numbers from the pure `core/visit-summary-stats.ts`) with edit, delete and doctor share links, and
  `/guardian/visit-summaries/print/:childId/:summaryId` is its A4 printout outside the shell
- `/guardian/first-then` — a child's First – Then board: the current board as the child sees it
  with Mark done / Undo / End ("From yesterday" on a board left over), and a "New board" form
  with card pickers (used before, today's open tasks for the First, starters, or typed), a Then
  length and a replace confirmation; polls every minute; behind `featureGuard('firstThen')`
- `/guardian/transition-warnings` — per child (`?child=<id>` from the `manage-children` On/Off
  line), the "Warn … before changes" switch, then lead times, kinds, quiet hours and per-item
  exceptions; saved as one PUT, so nothing reaches the child until Save
- `/guardian/house-rules` — household and personal house rules in markdown: pick a household or a child, see who has read each rule, add/edit (with a "small fix" that keeps the children's ticks)/move/remove, and read a rule with a child who can't read yet
- `/guardian/house-rules/print/children/:childId`, `/guardian/house-rules/print/groups/:groupId` — A4 portrait printouts for the fridge, outside the shell like the week-plan sheet
- `/guardian/babysitters` — the guardian's saved babysitters and nannies, which any of a child's
  guardians can pick in the pickup planner
- `/guardian/night-duty` — who is on duty each night for a child: the week ahead from tonight, where a
  night is changed or two nights are switched, and the fixed 1–4 week schedule versioned from a
  date (shown to the child as a "Tonight" card and printable as a Night row), plus a private iCal
  subscription link to the selected child's nights
- `/guardian/work-locations` — the guardian's own work locations, alternating weekly pattern, and
  per-day exceptions (used by the printable week plan; never shown to children)
- `/guardian/print` — quick print: pick a template and a start date, preview, print; create templates
- `/guardian/print/templates/:templateId` — the print template editor with a live preview
- `/guardian/print/sheet/:templateId?start=` — the printable sheet, deliberately outside the
  guardian shell so no navigation ends up on paper
- `/guardian/calendar` — day, work-week, rolling-week, and month views across every accessible
  calendar, plus event/task creation; "Skip day" on a repeating item's occurrence skips just that
  day (it stays in the list, muted, with Restore) while every other screen stops showing it
- `/guardian/task-library` — per-child task template and subtask management: routines and packing
  lists (items with weekdays, the "show the evening before" switch), "Copy to…" a sibling, archived
  templates (hidden after 30 days, revealed by "Show archived"), and the
  child's packing suggestions to approve or decline; `?child=<id>` preselects a child and opens
  the list with a waiting suggestion (the dashboard's "Packing suggestions: N" pill links here)
  ([design](../backend/analysis/packing-checklists.md))
- `/guardian/progress` — per child: answer reward requests (approve/decline), keep the reward
  list, and set the goal posts; the children overview on the dashboard links here with
  "Rewards waiting: N" ([design](../backend/analysis/reward-redemption.md))
- `/guardian/flash-cards` — behind the `flashCards` feature. A "Card sets" tab (list, create a
  maths set from a rule with a live example card or a text set, edit, delete with confirmation,
  inline cards editor for text sets) and a "Per child" tab (`?child=<id>` preselects): switch sets
  on and off, edit the game lengths (cards and stars, 1–5 rows; a hint when a game is longer than
  the set has different cards) and see the finished games, newest first
- `/guardian/admin` — profile, child, calendar, group, AI provider, data export, and account administration
- `/guardian/help` — every in-app help topic on one page; `?topic=<id>` scrolls to one. Every other
  guardian page (except onboarding) names its topic in its route's `data.helpTopic`, and the shell
  header's "?" button expands that topic inline above the page
  ([design](analysis/in-app-help.md))

### Child feature

The child-facing area is implemented in [src/frontend/buddy/src/app/features/child](../../src/frontend/buddy/src/app/features/child).

Current responsibilities:

- display the child home screen
- show the child's day view, including meals and ratings, medicine doses,
  pickup/drop-off assignments, and tasks when available
- let the child browse current and previous meal-plan weeks and rate meals
- show guardian links when available
- provide the child-specific entry route
- offer a menu (top-right of the child shell) for theme selection and sign out

The route definition is in [src/frontend/buddy/src/app/features/child/child.routes.ts](../../src/frontend/buddy/src/app/features/child/child.routes.ts).

The child routes currently include:

- `/child` — today's operational view and relationship summaries; the routine under way shows a
  time-left bar for the whole run and a disc on its current step, with Start / Pause / Keep going /
  Stop timer and a Focus link (unless a guardian turned timers off for the child); a packing list
  shows "n of m packed" and "Suggest something", and from its evening time tomorrow's list appears
  under "Pack for tomorrow" (ticked for tomorrow's date)
- `/child/mealplan` — current/historical meal plans and the child's own ratings
- `/child/calendar` — read-only seven-day agenda across accessible calendars
- `/child/rewards` — the child's spendable stars, the rewards a guardian set up with an "Ask for this" button on the affordable ones, requests waiting for a grown-up (withdrawable), and earlier answers; the child home links to it
- `/child/rules` — the child's own and each household's rules, with "New"/"Changed" chips and an "I've read this" button; the child home links to it and shows a "N rules to read" card
- `/child/homework` — the homework splitter: plan tonight's homework as parts with estimates, then work through focus chunks and breaks (lengths from the guardian, `homeworkChunks` on `GET /users/me`) with the shared time-left disc and a break idea per break, then "All done"; the session lives in `localStorage` (`core/homework-storage.ts`); behind `featureGuard('homework')`
- `/child/first-then` — the child's First – Then board: two big cards, Done unlocks the Then
  (with the shared time-left disc counting down from the server's `unlockedAt` when it has a
  length and timers are on), Not done yet and All done; a board from before today counts as none;
  polls every minute and on wake; behind `featureGuard('firstThen')`. The child home shows a card
  for it at the top while a board is current
- `/child/focus/:itemId` — one of today's routines one step at a time: a large time-left disc for the current step, the next step, and Done / Start / Pause; behind `featureGuard('taskLibrary')` and `visualTimersGuard` (timers off sends the child to `/child`)
- `/child/timer` — "My timer", linked from the child menu: a timer of the child's own from 2, 5, 10 or 15 minutes (kept on the device by `core/own-timer-storage.ts`, pure state in `core/own-timer.ts`), and the child's timer preferences (shape, size, colour, minutes, chime and sound), saved with `PATCH /users/me/timer-preferences`; behind `visualTimersGuard`

### Login feature

The login screen is in [src/frontend/buddy/src/app/features/login](../../src/frontend/buddy/src/app/features/login). It starts the Keycloak redirect flow and keeps the sign-in UX cleanly separated from the rest of the app.

When a session ends mid-use (Keycloak rejects the refresh token, or the API answers 401), the auth interceptor and `authGuard` (which runs as both `canActivate` and `canActivateChild` on `/guardian` and `/child`) send the user to `/login?reason=session-expired`, which shows a notice. After signing in, `roleRedirectGuard` returns them to the interrupted page if it's inside their own role tree (`core/pending-return-url.ts`). See [Expired sessions during in-app navigation](analysis/expired-session-handling.md).

### Invitation and email verification features

The invitation flow is in [src/frontend/buddy/src/app/features/invite](../../src/frontend/buddy/src/app/features/invite). It supports a public invitation preview and returns the user to the invitation after login so the invitation can be accepted in an authenticated session. Accepting a group or guardian invite requires a verified email address that matches the invited one; otherwise the API answers `403`. For `403 email_not_verified` the page asks the user to verify their email and come back to the link (`features/invite/email-not-verified.ts`) and offers a button that sends the verification email again; any other `403` shows the wrong-account error.

The email verification flow is in [src/frontend/buddy/src/app/features/verify-email](../../src/frontend/buddy/src/app/features/verify-email). It uses the same public-route pattern: a user can open a verification link while logged out, sign in if needed, and return to the pending token.

`shared/resend-verification` is the "Send verification email again" button (`POST /users/me/email/verify/resend`). It appears on the invite pages after a `403 email_not_verified`, and on the profile while the saved email is unverified. A `409 resend_cooldown` shows a "try again shortly" message.

### Start/end ranges

In every form with a start and an end (calendar create/edit, the sleep-diary bedtime ritual, work-day override ranges, the AI meal-plan period, medicine schedules), changing the start moves the end by the same amount, so the length is kept and the start can't end up after the end. Changing the end alone only changes the end. The pure helpers `shiftRangeEnd`, `shiftRangeEndDate` and `shiftRangeEndTime` in `core/date-utils.ts` do the arithmetic; `shared/time-range` uses the time variant, which may cross midnight.

## Shared services

The shared domain services live under [src/frontend/buddy/src/app/core](../../src/frontend/buddy/src/app/core). Their request
and response types are aliases of the API contract's schemas: `core/api/buddy-api.ts` is generated
from [docs/backend/openapi/buddy.json](../backend/openapi/buddy.json) with openapi-typescript
(`npm run api:types`, or `task docs:openapi` to regenerate the contract too), so a backend DTO
change shows up as a type error. Never edit the generated file; frontend CI fails if it is stale.
Enums arrive as member names (`'Owner'`, `'Dinner'`); only `kind` discriminators are numbers.

- `AccountService` resolves whether the user is a guardian or child
- `FeaturesService` loads the installation's feature flags (`GET /features`, anonymous, with
  `fetch` in an app initializer; every feature on if it fails) and answers `enabled(name)`
- `AiAssistantService` calls the AI provider-settings and AI mealplan-session
  endpoints (list/set/remove provider keys, test a connection, acknowledge data
  sharing, start a session, send a chat message, apply or discard the draft)
- `CalendarsService` lists accessible calendars and occurrences and manages
  calendar items (including their alarms, `updateItemAlarms`) and task completion
- `GroupsService` manages group membership, invitations, sharing policies, and
  group deletion
- `GuardiansService` calls the backend guardian endpoints, including deleting a child and the
  per-child language, time zone and visual-timer settings
- `ChildTimerService` holds the child-started visual timer (start / pause / resume / stop, and the
  auto-chain after a tick) for the child home and the focus view, kept on the device by
  `core/child-timer-storage.ts`; the timer itself is the pure `core/visual-timer.ts`, drawn by
  `shared/visual-timer`
- `ScreenWakeLockService` holds the Screen Wake Lock for the child's timer pages (ref-counted,
  re-requested when the page is shown again); pages use it through `keepAwakeWhile` in
  `core/keep-awake.ts`, which also refreshes the token every 4 minutes while a timer runs
  ([design](analysis/keep-screen-awake.md))
- `core/timer-preferences.ts` reads the signed-in child's timer preferences (from
  `UsersService.currentUser`, a signal that follows every `/users/me` PATCH): `shared/visual-timer`
  applies the colour and "show minutes" to every timer, and shape and size to the big ones;
  `chimeFor` decides whether and which sound plays on the focus view, the home and "My timer"
  (a guardian's `allowChime` wins), through `core/chime-when-time-runs-out.ts`
  ([design](analysis/child-timer-preferences.md))
- `TimeUpChimeService` plays the Web Audio chime the focus view sounds when a running step's time
  runs out; the focus view unlocks it on any tap, since browsers block audio until the user
  interacts, and it stays silent where Web Audio is missing or still blocked
- `MealplansService` calls meal-library, meal-plan, rating, group-sharing, iCal
  subscription-token and import (preview, commit, list, undo) endpoints, and the Mealie recipe
  links on library meals (link, unlink, create from a recipe), keeping the shared meal list in step
- `MealieService` calls the family's Mealie connection endpoints (get, connect, disconnect, test),
  recipe search, details and photo (a blob, since the route needs the bearer token), the Mealie
  import preview and the shopping lists (`postIdempotent` for adding a week, since Mealie adds
  quantities on every call); `mealieErrorKey` maps its `409`/`502` codes to messages. See
  [mealie-integration.md](../backend/analysis/mealie-integration.md)
- `MedicinesService` manages medicine schedules, dose status, effect notes, which medicines the effect summaries leave out, and group sharing
- `OnboardingService` reads and version-checks the guided setup's progress
  (`/users/me/onboarding`), decides whether a guardian enters the guide (`onboardingEntryGuard`
  on the guardian home), and derives each step's completion from the existing domain services
- `PickupsService` lists, assigns, and clears pickup/drop-off occurrences, and lists, creates
  (`postIdempotent`) and revokes the caller's own pickup iCal tokens
- `HouseRulesService` lists, adds (`postIdempotent`), edits, removes and reorders the rules of a child or group book, acknowledges a rule (for a guardian, on a named child's behalf), and loads everything one child is asked to keep
- `TransitionWarningsService` reads and writes a child's transition warning settings and per-item
  exceptions; `ChildWarningFeed` loads the signed-in child's settings and, only when they are on,
  today's occurrences and pickups for `TransitionWarningBanner` (in the `ChildPage` frame, so on
  every child page), refetching every 10 minutes and on wake; the warnings themselves are the pure
  `core/transition-warnings.ts`
- `ChildClockService` is the child's "today", tomorrow and time of day in their profile time zone
  (device zone until the user loads); every child page and `ChildTimerService` use it instead of
  the device's clock
- `FeelingsService` checks the child in (`postIdempotent`), undoes, reads the child's own day,
  logs/edits/removes/lists a guardian's view of a child's check-ins, sets prompt times and the
  display mode, manages share links and reads a shared view anonymously; the zone/tag catalog,
  `promptState` and `undoMsLeft` are the pure `core/feelings.ts`. The child's check-in card
  (`features/child/home/feelings-check-in`, on the child home page) takes "today" and "now" from
  `ChildClockService` and draws `shared/feeling-zone-buttons` and `shared/feeling-tag-chips`;
  the dashboard's `FeelingsToday` shows each child's check-ins today
- `VisitSummariesService` lists, gets (with the report), creates (`postIdempotent`), updates and
  deletes a child's visit summaries, manages their share links and reads a shared report
  anonymously. `core/print-page-style.ts` (`injectPrintPageStyle`) adds a print page's `@page`
  rule and keeps the dark theme off paper, for the week plan sheet and the visit summary
- `FirstThenService` reads, sets and acts on (complete / reopen / end, each with the revision the
  caller saw) a child's board as a guardian, and the child's own board on `/first-then/me`; the
  countdown, stale-board and today's-task suggestion rules are the pure `core/first-then.ts`, and
  `core/visible-poll.ts` is the shared poll-and-refresh-on-wake helper. The dashboard's
  `FirstThenToday` lists children with a current board
- `SleepDiaryService` logs, clears, and lists sleep diary nights, saves the hygiene notes, manages
  share links, and reads a shared diary anonymously by token
- `BabysittersService` manages the guardian's own babysitters and lists the babysitters a child's
  guardians can pick for that child
- `PrintTemplatesService` manages print templates (layout, rows, guardian name colors); the
  `WeekPlanLoader` in `features/guardian/print` composes a week from the existing services
- `NightDutyService` saves a child's fixed night schedule, sets, switches and clears single nights,
  and lists resolved nights (also for the child's own "Tonight" card); it also issues, lists and
  revokes the guardian's iCal subscription links to a child's nights
- `WorkLocationsService` manages the guardian's work locations, pattern, and exceptions, and lists
  resolved work days for the guardian or a co-guardian
- `TaskLibraryService` manages per-child task templates and subtasks (routines and packing lists,
  checklist options, copying to a sibling, and the child's suggestions), and backs the template
  picker on the calendar agenda's create-task form; `fetchTaskTemplates` reads a child's library
  without touching the editor's shared state (child home, dashboard pill)
- `ProgressService` loads a child's star count, unlocked milestones, and resolved goal-post
  info for the progress badge, lets a guardian configure a child's goal posts and reward
  catalog and approve or decline reward requests, and lets a child request or withdraw a reward
- `UsersService` loads the current profile, language, and email-verification state, resends the
  verification email, loads the
  account-deletion preview, downloads the personal-data export, and deletes the account
- `postIdempotent` (`http-idempotency.ts`) wraps `HttpClient.post` for create-style calls
  (calendars, groups, children, meals, medicine schedules, task templates, invites, email
  verification, ...) with a fresh `Idempotency-Key` header per call and retries a transient
  failure (network error or `5xx`) with that same key, so a dropped response can't create a
  duplicate resource -- see [Idempotency-Key (POST)](../backend/http-status-codes.md#idempotency-key-post)
  for the backend side of this contract
- `AuthInterceptor` attaches the access token to outgoing requests
- `TranslationService` resolves the UI's current language (see Localization below)
- `ThemeService` resolves the active light/dark theme (see Theming below)

## Localization (i18n)

The app supports English and Danish. Static UI text is a translation key resolved through
[`TranslationService`](../../src/frontend/buddy/src/app/core/i18n/translation.service.ts) and the
`translate` pipe, e.g. `{{ 'profile.title' | translate }}`, rather than a hardcoded string.
Dictionaries live under `src/frontend/buddy/src/app/core/i18n/translations/{en,da}/`, one file per
feature area, merged in that language's `index.ts`. `translations/index.ts` compares the full set of
dotted key paths of `en` and `da` at the type level, so a key missing from or extra in either
language (at any nesting depth) fails `tsc`/`ng build` with an error naming the offending keys,
instead of silently falling back to the raw key at runtime. CI additionally runs
`.claude/skills/i18n/check-parity.mjs` (`.github/workflows/frontend-tests.yml`), which also fails
on `{placeholder}` mismatches between the two languages and warns about identical en/da text.

No dictionary ships in the initial bundle: English and Danish are lazy chunks that
`loadDictionary` fetches the first time each is needed (English alone was over a quarter of the
initial bundle). `TranslationService.setLanguage` switches only once the dictionary has loaded, so
the screen never mixes languages, and the app initializer awaits the browser language's
dictionary, so the first screen is already translated, in Danish for a Danish browser. Unit specs
get English preloaded by `src/test-setup.ts`. The public
pages opened from emails and share links (invites, email verification, the shared sleep diary)
are lazy chunks too; only the login page is in the initial bundle.

The current language is a signal seeded from the browser's own language (`detectBrowserLanguage`
in `core/i18n/language.ts`) so the pre-auth login screen renders sensibly before any user is
known. Once `UsersService.ensureCurrentUser()` resolves, it's replaced with the signed-in user's
saved `language` from `GET /users/me` — itself defaulted from the browser's `Accept-Language`
header the first time that user's backend account was created (see
[docs/backend/users/flow.md](../backend/users/flow.md)), and changeable afterward from the
profile page (`PATCH /users/me/language`). A dynamic status/error message (e.g. "Name updated.")
is stored as a translation key on its signal rather than as literal text, and interpolated through
the pipe in the template using Angular's `as` narrowing, e.g. `@if (error(); as message) { {{
message | translate }} }` — a raw backend validation message (not a static UI string) is passed
through untranslated instead.

## Layout and breakpoints

Layout uses Tailwind's default breakpoints, mobile first (`sm` 640px, `md` 768px, `lg` 1024px,
`xl` 1280px), with no custom breakpoints and no `BreakpointObserver`. Every page must fit a 393px
phone; the documentation screenshot run fails on horizontal overflow. See
[responsive-layout.md](analysis/responsive-layout.md) for the plan and its decisions.

Two shared components hold the repeated spacing, so it is set in one place:

- **`app-page`** ([`shared/page`](../../src/frontend/buddy/src/app/shared/page/page.ts)) is the
  guardian page container: `mx-auto max-w-7xl`, side padding `px-4 sm:px-6 lg:px-8` and `py-8`.
  `width="3xl" | "4xl" | "5xl"` narrows the cap for form-like pages, and `backLink` plus a
  translated `backLabel` add the "Back to …" link above the content. The eyebrow, title and page
  actions differ between pages, so each page keeps them as its own content.
- **`app-card`** ([`shared/card`](../../src/frontend/buddy/src/app/shared/card/card.ts)) is the
  white guardian card: border, `shadow-sm` and padding `p-4 sm:p-6`. Its classes sit on the host,
  so a caller adds margins or a flex layout with its own `class`. The host is a plain element like
  the unnamed `<section>` it replaced; a card that should be a landmark adds `role="region"` and
  `aria-labelledby`.

The guardian's pages are listed once, in
[`shell/nav-items.ts`](../../src/frontend/buddy/src/app/features/guardian/shell/nav-items.ts),
grouped as Every day, Health & well-being, Routines and Family & helpers, each with its feature
flag. The **Menu** button in the sticky header
([`shell/nav-menu`](../../src/frontend/buddy/src/app/features/guardian/shell/nav-menu/nav-menu.ts))
shows those groups on all sizes, leaving out turned-off features and empty groups. The profile
menu next to it holds only account items: theme, Settings, Help, Sign out and the version. A new
guardian page gets an entry in `nav-items.ts`; `nav-items.spec.ts` fails for a top-level route
without one.

On phones the guardian shell adds a bottom tab bar
([`shell/tab-bar`](../../src/frontend/buddy/src/app/features/guardian/shell/tab-bar/tab-bar.ts))
with the `nav-items.ts` pages that have a `tab`: Today, Calendar, Meals and Sleep (the last two
follow their feature flags). It is hidden from `sm` up, when printing and on onboarding
(`data: { hideTabBar: true }`). On touch screens it also hides while a typing field (text input,
select, textarea) has focus, because iOS Safari doesn't shrink the layout viewport for the
keyboard and the fixed bar would float over the page. The bar starts hidden when a typing field
already has focus as it is created. For the same reason `styles.css` gives form
fields at least 16px text on touch screens (iOS zooms in on smaller text and doesn't zoom back);
button, submit, reset and image inputs are left out, as they are in the tab bar's typing-field
check. `index.html` sets `viewport-fit=cover` so `env(safe-area-inset-bottom)` clears the home
indicator; the body pads for the landscape notch, and the tab bar pads itself by the left and
right insets because the body padding doesn't reach a fixed full-width bar.

The dashboard's "Packing for tomorrow" card (`packing-tomorrow/`, behind `taskLibrary`) only
renders from a packing list's evening time until midnight while a child's list for tomorrow isn't
packed; it reads tomorrow's occurrences like "tasks today" reads today's.

On wide screens the dashboard packs its cards into CSS columns (two from `lg`, three from `2xl`)
so short cards leave no holes; nothing is wider than `max-w-7xl`, so pages line up with the shell
header. The help page caps its running text at `max-w-prose`.

Child pages share **`app-child-page`**
([`features/child/child-page`](../../src/frontend/buddy/src/app/features/child/child-page/child-page.ts)):
the warm background, a header with the page title (a back link to `/child`, or the logo on the
home page) and controls projected with the `childPageActions` attribute, and a `max-w-3xl` content
column, padded `px-4 sm:px-6 lg:px-8`. Child cards (`rounded-3xl border-4`) are padded
`p-5 sm:p-8`.

Touch targets: guardian pages keep their mouse density and grow only on touch screens, through
Tailwind's `pointer-coarse:` variant. Small inline text actions (Edit, Delete, Remove, Revoke,
Undo) get a 44px tap area from a transparent `::after` that doesn't move the layout
(`pointer-coarse:relative`, `pointer-coarse:after:absolute`, `pointer-coarse:after:-inset-x-2`,
`pointer-coarse:after:-inset-y-3.5`). Keep at least `gap-2` between such actions (`gap-y-4` on touch
where they wrap). Child-facing buttons are at least 44px (`size-11`) on every device.

## Icons and pictograms

An icon value is an emoji (`🪥`) or a bundled pictogram (`pictogram:brush-teeth`, the SVG
`public/pictograms/brush-teeth.svg`); see [pictograms.md](analysis/pictograms.md).

- Show an icon with **`app-icon`** ([`shared/icon`](../../src/frontend/buddy/src/app/shared/icon/icon.ts)),
  never `{{ x.icon }}`, which would print `pictogram:…` as text. It is decorative next to a title;
  `size="tile"` shows a pictogram at 48px on child task rows, and a failed image falls back to 🖼️.
- Where only text fits (an `<option>`, a label joined in TS) use the `iconText` pipe or function
  from `core/pictograms.ts`: the emoji, or nothing for a pictogram.
- Let a guardian choose one with **`app-icon-picker`**
  ([`shared/icon-picker`](../../src/frontend/buddy/src/app/shared/icon-picker/icon-picker.ts)):
  the emoji input plus a _Pictures_ popover. Bind `[(value)]` to a signal and pass the field's
  `name`, translated `label` (or `inputId` for a `<label for>`) and `inputClass`.
- A new pictogram (drawn with the `codex-pictogram` skill) needs an entry in `PICTOGRAMS` and its
  slug-to-key map in `core/pictograms.ts`, and a name in `translations/{en,da}/pictograms.ts`.
  `core/pictograms.spec.ts` fails when the list and the folder differ. A slug is stored in events,
  so it is never renamed or removed.

## Theming

The app supports light, dark, and system (OS-following) themes, chosen from the theme switcher in
the profile menu (top-right of the guardian shell) or, for a child, the equivalent menu
(top-right of the child shell). The selection is a `light` | `dark` | `system`
mode stored under `buddy_theme_mode` in `localStorage`
([`core/theme-storage.ts`](../../src/frontend/buddy/src/app/core/theme-storage.ts)) and resolved by
[`ThemeService`](../../src/frontend/buddy/src/app/core/theme.service.ts): `system` tracks
`prefers-color-scheme` live via a `matchMedia` listener, while `light`/`dark` override the OS
setting outright.

`App` applies the resolved theme by toggling a `dark` class on `<html>`, which Tailwind's
`dark:` variant is keyed off (`@custom-variant dark (&:where(.dark, .dark *));` in
[`styles.css`](../../src/frontend/buddy/src/styles.css)) instead of relying solely on
`prefers-color-scheme` media queries. `styles.css` also sets the `color-scheme` CSS property so
native widgets (checkboxes, date/color pickers, scrollbars) follow the active theme.
[`index.html`](../../src/frontend/buddy/src/index.html) re-applies the same class from the stored
preference in an inline script before Angular boots, to avoid a flash of the wrong theme on load.

## Current status

The frontend is an actively developed product shell with working domain workflows. See the
[Features](../../README.md#features) list in the root README for the up-to-date checklist of
implemented and planned features.

Children have a read-only calendar agenda; event and task creation remains a guardian workflow.
The child home keeps routines in separate, scannable sections rather than merging them into a
full calendar timeline. Theme selection (light/dark/system) is persisted per browser.

## Accessibility

The [accessibility check](accessibility.md) runs axe-core against every page, overlay and Keycloak
screen with demo data (`task test:a11y`) and explains how to check a page by hand with the WAVE
browser extension. Its design is in [Automatic accessibility check](analysis/accessibility-check.md).

## Design analysis

- [Automatic accessibility check](analysis/accessibility-check.md) — implemented axe-core check of
  every screen, light and dark, desktop and phone, with a grouped report and a sharded CI workflow;
  see also [the guide](accessibility.md)
- [Guardian onboarding](analysis/guardian-onboarding.md) -- implemented first-login
  setup guide for guardians with no groups or children, with resumable progress
- [Visual specification](analysis/visual-specification.md) — proposed data-type-to-component
  map and guardian/child visual language, applied to the Sleep Diary as a worked example
- [Responsive layout](analysis/responsive-layout.md) — implemented phone, tablet and wide-desktop
  layouts: no page wider than a phone (checked by the screenshot run on all three sizes), shared
  page and card components, touch targets, day lists for the week tables, a phone tab bar, and a
  gap-free dashboard
- [Installing Buddy on a kid's iPad](analysis/ipad-installation.md) — PWA vs. native install
  options, push notification support, and pricing
- [Mobile app and push notifications](../backend/analysis/mobile-app-and-notifications.md) —
  proposed installable PWA (manifest, service worker, update prompt, install guide) and Web Push
  notifications for reward requests, task completions, milestones, missed doses and reminders
- [Buddy as a mobile app](analysis/mobile-app.md) — proposed: the phases (installable shell, push,
  optional store builds), service-worker caching rules, staying signed in in standalone mode
  (Keycloak "Remember me" and a silent sign-in), safe areas, install guidance and app-store options
- [A single-day dashboard for the child home screen](analysis/child-day-dashboard.md) — layout
  options for today's meal plan, medicine, and tasks on the child home screen
- [Historical meal plans and children's ratings](analysis/mealplan-history-and-ratings.md) — what's
  implemented for browsing past meal-plan weeks and surfacing children's ratings
- [Creating events and seeing them across every accessible calendar](analysis/calendar-agenda-and-event-creation.md) —
  implemented guardian agenda/event workflow and child read-only access
- [Task library](analysis/task-library.md) — implemented per-child task template
  management and template-based task scheduling
- [Child calendar agenda](analysis/child-calendar-agenda-plan.md) — implemented read-only
  seven-day child calendar
- [Guardian calendar views](analysis/guardian-full-calendar-views.md) — implemented day,
  work-week, rolling-week, and month navigation
- [Calendar item alarms](../backend/analysis/calendar-item-alarms.md) — implemented alarm preset
  chips in the agenda forms, the agenda bell, and `VALARM`s in the iCal feed
- [Child progress and rewards](analysis/child-progress-and-rewards.md) — implemented progress
  summary, guardian-configurable goal posts, and reward redemption (see
  [Reward redemption](../backend/analysis/reward-redemption.md))
- [Pickup planning and daily views](analysis/pickup-planning-and-daily-views.md) — implemented
  guardian planner, guardian dashboard summary, and child read-only view
- [Week plan printing](analysis/week-plan-printing.md) — implemented A3/A4 landscape print
  sheet from saved templates, quick print flow, and template editor
- [Sleep diary](../backend/analysis/sleep-diary.md) — implemented guardian page and the public
  share view; the [visual specification](analysis/visual-specification.md)'s Sleep Diary example
  drove its controls (toggle, repeatable rows, the new `shared/time-range`)
- [Expired sessions during in-app navigation](analysis/expired-session-handling.md) — implemented
  redirect to `/login` with a "session expired" notice when the Keycloak session ends mid-use, and
  return to the interrupted page after signing in
- [Keep the screen awake while a child's timer runs](analysis/keep-screen-awake.md) — implemented
  `ScreenWakeLockService` and `keepAwakeWhile` on the four child timer pages: a Screen Wake Lock
  while a timer is running (2-minute grace after "Time's up") and a token keep-alive for the same
  span, so long timers neither dim the iPad nor end the session
- [In-app help for guardians](analysis/in-app-help.md) — implemented per-page inline help panel
  toggled from the shell header, a `/guardian/help` index, typed en/da help dictionaries and a
  coverage spec that requires help for every guardian page
- [Transition warnings](../backend/analysis/transition-warnings.md) — implemented countdown banner
  on every child page, guardian settings page with exceptions, the `manage-children` and onboarding
  reminders, and the child pages' "today" in the child's profile time zone
- [Feelings check-in](../backend/analysis/feelings-check-in.md) — implemented child check-in card
  (faces-only mode, undo, reminders), guardian page with the trend, settings and share links, the
  dashboard card and the public shared view
- [Doctor visit summary](../backend/analysis/doctor-visit-summary.md) — implemented summaries
  list and editor, the report page with share links, the A4 printout and the public shared view
- [First–Then board](../backend/analysis/first-then-board.md) — implemented guardian page with
  the board form, child page with the countdown, the child home card and the dashboard card
- [House rules](../backend/analysis/house-rules.md) — implemented guardian page, child page with
  a "rules to read" card on the child home, A4 printouts, and the shared markdown renderer and
  editor (see "Rendering markdown" below)
- [Visual time-left timer](analysis/visual-time-left-timer.md) — implemented countdown
  disc and bar for the child's current routine and subtask on `/child`, plus a `/child/focus/:itemId`
  focus page, with a per-child guardian switch on `manage-children`
- [Child timer preferences](analysis/child-timer-preferences.md) — implemented "My timer" page
  `/child/timer` with the child's own timer and look/sound preferences, the preferences applied in
  `shared/visual-timer`, three chime sounds, and the guardian's "Allow timer sound" switch and
  read-only summary on `manage-children`
- [Homework splitter](analysis/homework-splitter.md) — implemented child page `/child/homework`
  that splits homework into timed focus chunks with breaks and break ideas (browser-only sessions in
  `core/homework-session.ts`/`homework-storage.ts`), a "Homework" link and in-progress card on
  `/child`, and per-child focus/break selects on `manage-children`
- [Now / Next / Later strip](analysis/now-next-later.md) — proposed reduced child page `/child/now`
  with three cards (the current routine or event, the next item, and the rest of the day), opened
  from a "Just now" button on `/child`; frontend-only
- [Pictogram support](analysis/pictograms.md) — implemented in-house SVG pictograms on tasks,
  routine steps and First-Then boards, stored as `pictogram:<slug>` in the existing `Icon` string,
  rendered everywhere by `app-icon` and chosen with `app-icon-picker`

## Rendering markdown

`shared/markdown-view` (`<app-markdown-view [markdown]="rule.body" />`) is the one place the app
renders user-written markdown (house rules' bodies). `shared/markdown-editor` is the matching
input: a textarea with a Write/Preview switch (the preview is `markdown-view`), a toolbar that
inserts syntax (pure edits in `markdown-edits.ts`) and a character counter. `shared/markdown-view/markdown.ts` runs
`marked`'s lexer (pinned in `package.json`; its HTML renderer is never called) and maps the token
tree onto an allow-listed node model: headings (`#`/`##` drop to level 3), paragraphs, line breaks,
bold, italic, strikethrough, inline and block code, nested and numbered lists, read-only task lists,
GFM tables with alignment, block quotes, rules, and `http:`/`https:`/`mailto:` links (new tab,
`rel="noopener noreferrer"`). Anything else (raw HTML, images, other link schemes) is shown as its
source text. The template uses only interpolation and attribute bindings, never `innerHTML`, so
there is nothing to sanitize; a spec checks that Angular's sanitizer is never asked for HTML.

The app's Content-Security-Policy is enforced (`Caddyfile`). Keep the app free of inline scripts
and inline event handlers: the pre-boot theme script lives in `public/theme-init.js`, and
`inlineCritical` is off in `angular.json` because critical-CSS inlining adds an `onload` handler.

## Local development

Use the [development container guide](../../.devcontainer/README.md) for local
PostgreSQL, Keycloak, API, and certificate setup. From the frontend app folder:

```bash
cd src/frontend/buddy
npm install
npm start
```

The app runs by default on the Angular dev server at <http://localhost:4300/>.

## Testing

Unit tests run through Angular's `@angular/build:unit-test` builder (Vitest under the hood):

```bash
cd src/frontend/buddy
npm test
```

### Mutation testing

StrykerJS is wired up (`stryker.conf.json`) to check that the unit test suite actually catches
regressions, not just that it runs. Angular 22's new test builder wraps Vitest internally rather
than exposing a standalone `vitest.config.ts`, so Stryker drives it through its built-in command
test runner (`npm test -- --watch=false`) instead of the `@stryker-mutator/vitest-runner` plugin —
treating `ng test` as a black-box pass/fail command avoids having to reimplement the builder's
internal Vitest wiring (jsdom, TestBed initialisation, Angular template compilation) in a
separate config file.
The TypeScript checker (`checkers: ["typescript"]`) still runs ahead of the test command to skip
mutants that don't compile, without needing the Vitest API integration.
The command runs with `NG_BUILD_TYPE_CHECK=0` so the Angular build skips type checking: Stryker's
mutant switches widen inferred types in mutated files, which would otherwise break `strictTemplates`
checking of their templates and fail the initial test run.

`concurrency` is capped at `4` in the checked-in config — each mutant reruns a full `ng test`
build, and higher concurrency was observed to cause build contention and false timeouts in this
devcontainer. Raise it if your machine handles more parallel builds comfortably.

```bash
cd src/frontend/buddy
npm run test:mutation
```

The HTML report is written to `reports/mutation/index.html` (git-ignored).
The command appends `$MUTATION_SPECS` (`--include` flags for `ng test`), which
`scripts/mutation-batch.sh` sets to the specs that exercise the batch's files, so a
mutant doesn't re-run the whole suite. The generated `buddy-api.ts` types are not mutated.
See [nightly mutation testing](../testing.md#nightly-mutation-testing) for the CI batches.
Coverage is still intentionally small: the current suite contains the app
shell spec and a profile-management spec, so many mutants can report as
uncovered rather than killed. That is a test-coverage signal, not a tooling
failure.
