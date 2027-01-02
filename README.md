# Buddy

Buddy is a family coordination tool for parents and guardians of children with
ADHD. It provides shared calendars, medication tracking with dose status, and
family meal and pickup planning, all designed around the core insight that kids
with ADHD often struggle less with knowing _what_ to do than with keeping track
of _when_ and _what's next_. Guardians can plan structure and daily routines,
while children see a personalized day view that helps them stay on track.

## Why Buddy

The challenge isn't usually knowing "I need to take this medicine" or "we're
eating dinner"—it's remembering when, and then actually doing it. Buddy is
built around that reality: shared calendars for events and tasks, structured
medication schedules with daily dose tracking, and a family meal library so
guardians can plan meals once and have them show up for every child. Pickup and
drop-off schedules make responsibility explicit, including guardian, sibling,
self-escort, and playdate arrangements. The child gets a clear, interactive
view of their day; the guardian gets visibility and the ability to adjust plans
in real time.

## Features

### Guardian

- [ ] Social stories: short illustrated stories, linked to a calendar event, that prepare a
      child for something new such as the dentist or a trip (proposed, not yet implemented — see
      [Social stories](docs/backend/analysis/social-stories.md))
- [x] Guided setup for guardians with no groups or children: one group, children, optional
      invitations, a shared calendar, a first routine and a meal plan, resumable and deferrable
      (see [Guardian onboarding](docs/frontend/analysis/guardian-onboarding.md))
- [x] Create child accounts and manage guardian/child relationships, including
      resetting a child's password (children have no email for a self-service reset)
- [x] Shared calendars: day, work-week, rolling-week, and month views, with
      event/task creation across personal and group-owned calendars
- [x] Medicine schedules with daily dose times and dose-status tracking
- [x] Family meal library and meal-plan assignment, with meal ratings and
      group-shared meal plans
- [x] Private iCal subscription links for the family's meal plan
- [x] Chat-based AI assistant that drafts meal-plan assignments, with
      BYOK AI provider settings management
- [x] Limit the meals sent to the AI assistant to rated meals and/or meals served
      in the last 30/60/90 days
- [x] Import historical meal plans from notes and CSV files, with review and undo
- [x] Pickup and drop-off scheduling (guardian, sibling, self-escort,
      playdate, and babysitter assignments)
- [x] Reusable task library with ordered, timed subtasks, schedulable onto a
      calendar
- [x] Group and calendar sharing/permissions management
- [x] Configurable goal posts and gamified progress tracking for children
- [x] Profile, calendar, group, child, and account administration
- [x] Sleep diary logging for children, with a revocable, expiring share link
      that lets a doctor read a printable 14-day view without an account
- [x] Printable A3/A4 landscape week plans from saved, shareable templates
- [x] Guardian work locations with alternating weekly patterns and per-day
      exceptions
- [x] Saved babysitters/nannies for pickup and drop-off
- [x] In-app help: a help panel on every guardian page and a help index, in English and Danish
- [x] House rules for a household (group) and for each child, written in markdown, which
      children read and acknowledge, and which print on A4 for the fridge
- [x] Calling names: a guardian can choose what their children call them ("Mom", "Far"), shown
      instead of their first name on the child's home page and the printed week plan
- [x] Medicine effect and side-effect notes: daily ratings of focus, calm, impulses and mood and
      of side effects, linked to the dosage the child was on, with a by-dose-period summary for
      dose-adjustment conversations (see
      [Medicine effect and side-effect notes](docs/backend/analysis/medicine-effect-notes.md))
- [x] First–Then board: a guardian pairs a non-preferred task with a preferred activity
      ("first homework, then iPad"), and the child ticks off the first card to unlock the second,
      with an optional countdown — see [First–Then board](docs/backend/analysis/first-then-board.md)
- [x] Skip one occurrence of a repeating appointment or task on a single day, without changing
      or ending the series, and restore it again — see
      [Skipping single occurrences](docs/backend/analysis/skip-occurrences.md)
- [x] Per-item alarms (VALARM) in the calendar iCal feed, for subscribing calendar apps
      (see [Calendar item alarms](docs/backend/analysis/calendar-item-alarms.md))
- [x] Doctor visit summary: one printable A4 report of sleep, doses, effect notes and feelings for
      a chosen period of at most 92 days, with one revocable, expiring doctor share link (see
      [Doctor visit summary](docs/backend/analysis/doctor-visit-summary.md))
- [x] Draft and publish house rules: guardians write and refine a rule before the children see it,
      then publish one rule or all drafts at once (see
      [House rules publishing](docs/backend/analysis/house-rules-publishing.md))
- [x] Mark meals as eating out (at friends/family or a restaurant), so the AI assistant never
      suggests them and leaves those slots alone
- [x] Leave medicines out of the effect summary: switch off medicines such as vitamin D in the
      dose-period summary; the doctor visit summary drops them and says how many were left out (see
      [Leaving medicines out of the effect summary](docs/backend/analysis/medicine-effect-inclusion.md))
- [x] Mealie integration: connect the family's self-hosted Mealie, link meals to recipes, import
      Mealie's meal plan and send the week's recipes to a Mealie shopping list (see
      [Mealie integration](docs/backend/analysis/mealie-integration.md))
- [x] Private iCal subscription link with the pickups and drop-offs a guardian is assigned to,
      across all their children, with a reminder before each timed slot (see
      [Pickup iCal feed](docs/backend/analysis/pickup-ical-feed.md))
- [x] Night duty: a fixed (1–4 week) schedule of who is responsible for a child at night, with
      per-night overrides, switches and free-text notes such as a weekly screen night, shown on
      the printed week plan and as a "Tonight" card for the child
- [x] Private iCal subscription link to a child's night duty, one all-day event per planned
      night such as "Night: Dad · Screen night", following overrides as they are saved (see
      [Night duty iCal feed](docs/backend/analysis/night-duty-ical-feed.md))
- [x] Night duty in the sleep diary: each logged night shows who was on duty and the night's
      note, as night duty planned it, so guardians can spot patterns across homes
- [x] Print a child's sleep diary for a chosen period of up to 92 nights on A4, with the clinic
      form's columns and who was on duty each night (see
      [Sleep diary printing](docs/frontend/analysis/sleep-diary-printing.md))
- [x] Calendar iCal links can be limited to my tasks, so every member can subscribe (see
      [Calendar iCal feed: mine + unassigned](docs/backend/analysis/calendar-ical-feed-mine-and-unassigned.md))

### Child

- [ ] Now / Next / Later strip: a reduced day view with three cards for overwhelmed moments
      (proposed, not yet implemented — see
      [Now / Next / Later strip](docs/frontend/analysis/now-next-later.md))
- [x] Personalized day view: meals and ratings, medicine doses,
      pickup/drop-off assignments, and tasks
- [x] Read-only seven-day calendar agenda
- [x] Browse current and previous meal-plan weeks and rate meals
- [x] View linked guardians
- [x] Complete tasks from the day view
- [x] View progress and unlocked milestones
- [x] Spend stars on guardian-defined rewards, approved by a guardian
- [x] Visual time-left timer on the current routine and subtask, with a focus view, that a
      guardian can turn off per child — see
      [Visual time-left timer](docs/frontend/analysis/visual-time-left-timer.md)
- [x] Transition warnings before events, tasks and pickups: a countdown on the child's screen, off
      until a guardian turns it on per child — see
      [Transition warnings](docs/backend/analysis/transition-warnings.md)
- [x] Feelings check-ins: the child taps a colour and a face (faces only for a young child), a
      guardian logs observations and sees a 14-day trend next to sleep and doses, with reminder
      times and a doctor share link — see
      [Feelings check-in](docs/backend/analysis/feelings-check-in.md)
- [x] Weekday packing checklists on the day view, shown the evening before, one star per packed list,
      with guardian-approved child suggestions, copying a template to a sibling and an evening
      "Packing for tomorrow" dashboard card — see
      [Packing checklists](docs/backend/analysis/packing-checklists.md)
- [x] Homework splitter: the child splits tonight's homework into timed focus chunks with breaks
      and break ideas, using focus and break lengths a guardian sets per child — see
      [Homework splitter](docs/frontend/analysis/homework-splitter.md)
- [x] Pictograms: in-house picture symbols on tasks, routine steps and First-Then boards for
      children who don't read yet (see [Pictogram support](docs/frontend/analysis/pictograms.md))
- [x] The screen stays on, and the session alive, while a child's timer runs, so a long timer
      neither dims the iPad nor signs the child out — see
      [Keep the screen awake](docs/frontend/analysis/keep-screen-awake.md)
- [x] A soft two-note chime in the focus view when the current step's time runs out (issue #49)
- [x] The child picks how their timers look and sound (circle or bar, size, colour, minutes on
      or off, a chime and which sound) and starts a timer of their own on "My timer"; a
      guardian sees the choices and can mute the sound (issue #50) — see
      [Child timer preferences](docs/frontend/analysis/child-timer-preferences.md)
- [x] Flash cards: a guardian makes text sets or maths sets (generated from a rule) and switches
      them on per child with game lengths (cards and stars); the child flips cards, answers "I
      knew it" or "Not yet", sees missed cards once more, and earns stars once per set and day
      (on by default, `Features__FlashCards=false` turns it off; issue #132) — see
      [Flash cards](docs/backend/analysis/flash-cards.md)
- [x] Built-in flash-card sets: 16 ready-made, read-only sets (clock with an SVG clock face and
      Danish time words, sight words, letters, English words, countries with flags) a guardian
      switches on for a child like any set (issue #133) — see
      [Flash cards](docs/backend/analysis/flash-cards.md#built-in-sets)
- [x] Flash cards come up more often when a child struggles with them (issue #134) — see
      [Adaptive draw](docs/backend/analysis/flash-cards.md#adaptive-draw)

### Platform

- [x] Keycloak authentication, token lifecycle, and role-based routing by Keycloak group: only
      `buddy-guardian` members see the guardian pages and only `buddy-child` members the child
      board; an account in neither group can't use Buddy
- [x] Group and guardian invitations and email-verification flows; an invitation can only be
      accepted by an account with a verified email address that matches the invited one
- [x] English and Danish localization
- [x] Light, dark, and system theme selection
- [x] Per-user and per-feed rate limiting on every API endpoint
- [x] GDPR: account and child erasure, data export, AI data minimization and retention, and
      health-data read audit logs. What you still have to do when you run Buddy is in
      [PRIVACY.md](PRIVACY.md)
- [x] Per-installation feature flags to turn optional features off
- [ ] Installable mobile app (PWA) with push notifications for reward requests, completed tasks,
      milestones, missed doses and reminders (proposed, not yet implemented — see
      [Mobile app and push notifications](docs/backend/analysis/mobile-app-and-notifications.md)
      and [Buddy as a mobile app](docs/frontend/analysis/mobile-app.md))
- [x] Versioned multi-arch Docker images (amd64 and arm64) published to the GitHub Container
      Registry on every release
- [x] Software bills of materials (SBOMs) for the backend, frontend and every published image,
      attested in GHCR and attached to each GitHub release
- [x] Image digests (`sha256`) on every GitHub release, as assets and in the notes, to pin and
      verify the exact images a release built
- [x] Read-only MCP server so a guardian can read family data from an LLM client (Claude,
      VS Code, ChatGPT) with their own Keycloak sign-in — see
      [Connecting an AI app](docs/mcp-setup.md)
- [x] Automatic accessibility check: axe-core opens every page, dialog and Keycloak screen with demo data
      in light and dark theme on desktop and phone, runs on pull requests, reports the findings and
      fails on an error on any screen (`task test:a11y`; see
      [Accessibility check](docs/frontend/accessibility.md) and
      [its design](docs/frontend/analysis/accessibility-check.md))

## Repository structure

```text
src/
  backend/   .NET API with event-sourced aggregates, Marten/PostgreSQL storage,
             and Keycloak-backed authentication
  frontend/  Angular application for guardians and children
  load-tests/ k6 performance and load tests against an isolated, production-sized stack
docs/
  backend/   Backend glossary, flow docs, HTTP semantics, and design analyses
  frontend/  Frontend architecture, feature status, and design analyses
agents/      Reusable agent skills, examples, templates, and samples
deploy/      Production Docker Compose and Caddy deployment
```

- [Architecture](docs/architecture.md) — C4 context and container diagrams.
- [Backend documentation](docs/backend/README.md) — domain glossary, user
  flows, HTTP semantics, and design analysis documents.
- [Frontend documentation](docs/frontend/README.md) — Angular app shell,
  auth flow, feature layout, and current product status.
- [Development container](.devcontainer/README.md) — local services,
  environment setup, ports, and first-run Keycloak configuration.
- [Git hooks](.devcontainer/git-hooks/README.md) — opt-in `pre-commit`
  format/lint checks and a `post-commit` hook that uses Claude, Codex, or
  GitHub Copilot to keep `docs/`, this README and `TODO.md` in sync with commits.
- [Screenshots](docs/screenshots/README.md) — every page of the app with demo
  data; regenerate with `task docs:screenshots`.
- [Testing](docs/testing.md) — commands for frontend, backend, mutation and
  load test suites.
- [Installation](docs/installation.md) — how to install your own Buddy, and every setting and
  command-line argument it takes.
- [Deployment](deploy/README.md) — production Docker Compose and Caddy setup.
- [Privacy and GDPR](PRIVACY.md) — what Buddy does with children's data, and the checklist for
  anyone who runs it.
- [Versioning](docs/versioning.md) — release tags (`v1.2.0`) and how the version
  reaches the API (`GET /version`) and the frontend.
- [Agent packages](agents/README.md) — reusable coding and documentation skills.
- [Backend app guide](src/backend/buddy/README.md) — running, configuring, and
  laying out the API implementation.
- [Frontend app guide](src/frontend/buddy/README.md) — running, configuring,
  and laying out the Angular frontend.
- [docs/README.md](docs/README.md) — the documentation landing page.

## Core concepts

- **User** — an authenticated person (guardian or child), backed by
  Keycloak for authentication and modeled locally as an event-sourced
  aggregate with profile and email state. See the
  [glossary](docs/backend/glossary.md).
- **Calendar** — a scheduling container of events and tasks, owned by a
  user or a group, with per-member roles such as `Owner`, `Contributor`, and
  `Viewer`.
- **Group** — a collection of users, such as a family, with roles such as
  `Owner`, `Admin`, and `Member`, allowing shared ownership and permission
  mapping across calendars. See
  [Group-owned calendars and permissions](docs/backend/analysis/group-owned-calendars-and-permissions.md).
- **Guardian/child relationships** — how a guardian is linked to a child's
  account and what that grants them. See
  [Child accounts and guardian/parent roles](docs/backend/analysis/child-accounts-and-guardian-roles.md).
- **Medicine schedule** — a child-facing medication routine with
  daily dose times, dose tracking, and per-dose `Taken` / `Skipped` states.
  See [Medicine schedules](docs/backend/analysis/medicine-schedules.md).
- **Meal plan** — a family meal library and daily slot assignments for
  breakfast, lunch, dinner, and snacks, with meal rating and archival
  functionality.
- **Pickup schedule** — a per-child weekly plan for pickup and drop-off slots,
  with explicit guardian, sibling, self-escort, playdate, and babysitter
  assignments. See [Pickup and drop-off schedules](docs/backend/analysis/pickup-schedules.md).
- **Babysitter list** — each guardian's saved babysitters and nannies, which any
  of a child's guardians can pick for a pickup slot. See
  [Babysitters](docs/backend/analysis/babysitters.md).
- **Task library** — a child-specific collection of reusable task templates
  with ordered, timed subtasks that a guardian can schedule onto a calendar.
  See [Task Library flow](docs/backend/task-library/flow.md).

## Documentation map

### Backend docs

- [Users flow](docs/backend/users/flow.md)
- [Calendars flow](docs/backend/calendars/flow.md)
- [Groups flow](docs/backend/groups/flow.md)
- [Guardians flow](docs/backend/guardians/flow.md)
- [Medicines flow](docs/backend/medicines/flow.md)
- [Mealplans flow](docs/backend/mealplans/flow.md)
- [Pickups flow](docs/backend/pickups/flow.md)
- [Babysitters flow](docs/backend/babysitters/flow.md)
- [Task Library flow](docs/backend/task-library/flow.md)
- [Progress flow](docs/backend/progress/flow.md)
- [Glossary](docs/backend/glossary.md)
- [HTTP status code semantics](docs/backend/http-status-codes.md)
- [Health checks and observability](docs/backend/observability.md)

### Design analyses

- [GDPR: erasure, export and data minimization](docs/backend/analysis/gdpr-data-protection.md)
- [Group-owned calendars and permissions](docs/backend/analysis/group-owned-calendars-and-permissions.md)
- [Aggregate roots and their relationships](docs/backend/analysis/aggregate-roots.md)
- [All-day calendar items](docs/backend/analysis/calendar-all-day-items.md)
- [Integration testing strategy](docs/backend/analysis/integration-testing-strategy.md)
- [Mutation testing strategy](docs/backend/analysis/mutation-testing-strategy.md)
- [Performance and load testing with k6](docs/backend/analysis/load-testing-k6.md)
- [Validation rules](docs/backend/analysis/validation-rules.md)
- [Child accounts and guardian/parent roles](docs/backend/analysis/child-accounts-and-guardian-roles.md)
- [Guardian-managed child language](docs/backend/analysis/child-language-settings.md)
- [Calling names for guardians](docs/backend/analysis/guardian-calling-names.md)
- [Guardian-managed child time zone](docs/backend/analysis/child-timezone-settings.md)
- [Medicine schedules](docs/backend/analysis/medicine-schedules.md)
- [Meal plans](docs/backend/analysis/mealplans.md)
- [Group-shared meal plans](docs/backend/analysis/group-owned-mealplans.md)
- [Meal plan iCal feed](docs/backend/analysis/mealplan-ical-feed.md)
- [Importing historical meal plans](docs/backend/analysis/mealplan-import.md)
- [AI assistant meal filter](docs/backend/analysis/ai-assistant-meal-filter.md)
- [Mealie integration](docs/backend/analysis/mealie-integration.md)
- [Pickup and drop-off schedules](docs/backend/analysis/pickup-schedules.md)
- [Pickup iCal feed](docs/backend/analysis/pickup-ical-feed.md)
- [Calendar iCal feed: mine + unassigned](docs/backend/analysis/calendar-ical-feed-mine-and-unassigned.md)
- [Night duty iCal feed](docs/backend/analysis/night-duty-ical-feed.md)
- [Babysitters](docs/backend/analysis/babysitters.md)
- [Gamified progress](docs/backend/analysis/gamified-progress.md)

## Installing Buddy

To run Buddy for a family, install it on a server of your own (or on Azure Container Apps).
Once it is running, the first guardian who signs in gets a guided setup in the app.

- **What you need:** a Linux server (amd64 or arm64, 2 CPUs and 4 GB of memory or more) with
  Docker, the compose plugin, `git` and [Task](https://taskfile.dev); a domain with DNS records for
  `app.`, `api.` and `auth.`; and an SMTP account for invitation and verification emails.
- **Published images:** every release is published to the GitHub Container Registry as
  `ghcr.io/kimipsen/buddy-api`, `buddy-frontend` and `buddy-keycloak`, for amd64 and arm64.
  Check out the release tag and run `task deploy:pull`. To build the images on the server instead
  (for a fork), run `task deploy`.
- **Settings:** copy `deploy/.env.example` to `deploy/.env` and fill in the server's hostname,
  the three domains, the PostgreSQL and Keycloak admin passwords and the `Mail__*` settings.
  Optional lines turn off features this family doesn't use (`Features__Medicines=false`).
- **First Keycloak setup:** sign in at `https://auth.<your domain>` as the admin, import the
  `buddy` realm and point its `buddy-frontend` client at your app's domain. Then put a new
  `buddy-admin-cli` secret in `.env` and create the first guardian account in the
  `buddy-guardian` group.

The [installation guide](docs/installation.md) has the steps in full, plus every setting and
command-line argument. The [VM deploy guide](deploy/README.md) covers one server in depth,
including backups, upgrades and rollback, and the [Azure deploy guide](deploy/README-azure.md)
covers Azure Container Apps.

## Getting started

To work on Buddy's code, use the development environment below. The supported local environment is the VS Code development container. It
provides .NET, Node, npm, Angular CLI, Docker, PostgreSQL tooling, and the
service network expected by the checked-in development configuration.

1. Create the local environment file before opening the container:

```bash
cp .devcontainer/.env.example .devcontainer/.env
```

2. Open the repository in VS Code and run **Dev Containers: Reopen in
   Container**. On a first run, complete the PostgreSQL and Keycloak setup in
   the [development container guide](.devcontainer/README.md); the current
   Compose file does not create the `keycloak` database or import the `buddy`
   realm automatically.

3. Start the backend:

```bash
cd src/backend/buddy
dotnet run
```

See the [backend app guide](src/backend/buddy/README.md) for configuration
details and project layout.

4. In another terminal, install dependencies and start the frontend:

```bash
cd src/frontend/buddy
npm install
npm start
```

The frontend is available at `http://localhost:4300`. See the
[frontend app guide](src/frontend/buddy/README.md) for build and runtime
configuration details, and the [testing guide](docs/testing.md) for test
commands.

## License, security and contributing

Buddy is released under the [MIT License](LICENSE). To report a security
problem, follow [SECURITY.md](SECURITY.md); please don't open a public issue.
To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md).
