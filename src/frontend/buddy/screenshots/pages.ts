// Every page the documentation shows. To add a screenshot, add an entry here and re-run
// `task docs:screenshots`; the PNG and its section in docs/screenshots/README.md are generated.
//
// src/app/screenshot-coverage.spec.ts fails when an app route has neither an entry here nor a
// reason in UNCAPTURED_ROUTES, so a new page can't ship without its screenshot.
//
// No imports on purpose: that unit spec imports this file, and it must not pull in Node or
// Playwright code.

// What the demo seed (demo-family.ts) hands to the capture spec.
export interface DemoFamily {
  guardian: { username: string; password: string };
  child: { username: string; password: string };
  printTemplateId: string;
  groupInviteToken: string | null;
  guardianInviteToken: string | null;
  sleepDiaryShareToken: string | null;
  feelingsShareToken: string | null;
  // Emil's demo doctor visit summary and its share link.
  visitSummaryId: string | null;
  visitSummaryShareToken: string | null;
  // The demo child (Emil) and the family group, for the house rules printouts.
  childId: string;
  groupId: string;
  // Emil's daily morning routine (a template-scheduled task), for the focus view.
  morningRoutineItemId: string;
  // The 14 demo days (first to last, yyyy-MM-dd) the shared sleep-diary and feelings pages open
  // on. Without it they default to the real last 14 days, which holds none of the demo data.
  sharedRange: { from: string; to: string };
}

export interface ScreenshotPage {
  // File name (without .png) under docs/screenshots/, also the test title.
  name: string;
  title: string;
  description: string;
  // Who is signed in: the demo guardian (Sara), the demo child (Emil), or nobody.
  as: 'guardian' | 'child' | 'anonymous';
  // The route pattern this page covers, exactly as the app's route config spells it out in full
  // (e.g. '/guardian/print/templates/:templateId'). Opened as-is unless `path` is given.
  route: string;
  // The URL to open when `route` has parameters, built from the seeded demo data. Returning null
  // skips the page (e.g. no invite token could be read from Mailpit).
  path?: (demo: DemoFamily) => string | null;
  // Text that must be visible before capturing, so the screenshot isn't taken mid-load.
  waitFor?: string;
  // Capture the whole scrollable page instead of just the viewport (default true).
  fullPage?: boolean;
  // A time of day ('HH:mm', in the demo family's time zone) on the demo day the browser clock is
  // fixed at, so a page that depends on the time (the visual timer) shows the same moment on every
  // run. Without it the clock is fixed at the demo's "now". Every page runs on a fixed clock.
  clock?: string;
  // localStorage entries to put in place before the page loads, for state that lives only in the
  // browser (a homework session). Called with the capture's "now" and today's date (yyyy-MM-dd)
  // in the demo family's time zone.
  localStorage?: (nowMs: number, today: string) => Record<string, string>;
}

export const SCREENSHOT_PAGES: readonly ScreenshotPage[] = [
  {
    name: 'login',
    title: 'Login',
    description: 'The sign-in page. Authentication is handled by Keycloak.',
    as: 'anonymous',
    route: '/login',
  },
  {
    name: 'login-session-expired',
    title: 'Login after an expired session',
    description:
      'Where an expired session lands: the sign-in page with a notice. Signing in returns to the page that was interrupted.',
    as: 'anonymous',
    route: '/login',
    path: () => '/login?reason=session-expired',
    waitFor: 'Your session expired',
  },
  {
    name: 'guardian-dashboard',
    title: 'Guardian dashboard',
    description:
      'Today at a glance: meals, tasks, events, medicine, pickups and the children, with a pill for a child’s packing-list suggestions. On a weekday evening a “Packing for tomorrow” card lists the lists not yet packed.',
    as: 'guardian',
    route: '/guardian',
    waitFor: 'Emil',
  },
  {
    name: 'guardian-onboarding',
    title: 'Guided setup',
    description:
      'The first-login guide for a guardian with no groups or children: group, children, other adults, a shared calendar, a first routine and a meal plan, one step at a time. Sara already has a group, so step 1 also offers to continue with it.',
    as: 'guardian',
    route: '/guardian/onboarding',
    waitFor: 'Use Holm family',
  },
  {
    name: 'guardian-calendar',
    title: 'Calendar',
    description: 'Shared family calendars with events and tasks.',
    as: 'guardian',
    route: '/guardian/calendar',
  },
  {
    name: 'guardian-calendar-new',
    title: 'New task or event',
    description: 'The page for adding a task or an event to a calendar.',
    as: 'guardian',
    route: '/guardian/calendar/new',
    waitFor: 'Save and add another',
  },
  {
    name: 'guardian-task-library',
    title: 'Task library',
    description:
      'Reusable routines broken into small, timed steps, and packing lists whose items can apply on some weekdays only. A child’s suggestions wait above the list for a guardian to approve.',
    as: 'guardian',
    route: '/guardian/task-library',
    // As from the dashboard's "Packing suggestions" pill, which opens Emil's school bag with his
    // suggestion waiting.
    path: (demo) => `/guardian/task-library?child=${demo.childId}`,
    waitFor: 'Suggested by Emil',
  },
  {
    name: 'guardian-progress',
    title: 'Progress',
    description:
      'Completed tasks earn stars. The guardian answers reward requests, keeps the reward list and sets the goal posts.',
    as: 'guardian',
    route: '/guardian/progress',
    waitFor: 'Choose Friday’s dinner',
  },
  {
    name: 'guardian-flash-cards',
    title: 'Flash cards',
    description:
      'The library of card sets (maths rules such as addition up to 20, or text sets with questions and answers), the built-in sets (clock, sight words, letters, English words and countries, each with an example card, the clock face included) and, per child, which sets they can play, the game lengths (cards and stars) and the finished games.',
    as: 'guardian',
    route: '/guardian/flash-cards',
    waitFor: 'Plus up to 20',
  },
  {
    name: 'guardian-mealplan',
    title: 'Meal plan',
    description: "The week's meals per slot, picked from the child's meal library.",
    as: 'guardian',
    route: '/guardian/mealplan',
    waitFor: 'Chicken tacos',
  },
  {
    name: 'guardian-mealplan-ai-assistant',
    title: 'Meal plan AI assistant',
    description:
      'Plan meals with an AI provider of your choice (needs an API key), optionally only from rated or recently served meals.',
    as: 'guardian',
    route: '/guardian/mealplan/ai-assistant',
    waitFor: 'Start a new session',
  },
  {
    name: 'guardian-mealplan-import',
    title: 'Import older meal plans',
    description:
      'Paste a note or upload a CSV of earlier plans, review the matched meals, and undo an import.',
    as: 'guardian',
    route: '/guardian/mealplan/import',
    waitFor: '2025-03-02 – 2025-03-08 · 7 days',
  },
  {
    name: 'guardian-medicine',
    title: 'Medicine',
    description: 'Medicine schedules and daily dose tracking.',
    as: 'guardian',
    route: '/guardian/medicine',
    waitFor: 'Methylphenidate',
  },
  {
    name: 'guardian-medicine-effects',
    title: 'Medicine effects',
    description:
      'Daily ratings of focus, calm, impulses, mood and side effects, with a summary by dose period for the doctor.',
    as: 'guardian',
    route: '/guardian/medicine/effects',
    waitFor: 'Usually wore off around',
  },
  {
    name: 'guardian-sleep-diary',
    title: 'Sleep diary',
    description:
      'Log a night in the same fields as a sleep clinic’s form, review the last 14 nights, keep the diary-wide sleep hygiene notes and share a read-only link with a doctor.',
    as: 'guardian',
    route: '/guardian/sleep-diary',
    waitFor: '9 h 25 min',
  },
  {
    name: 'guardian-sleep-diary-print',
    title: 'Sleep diary printout',
    description:
      'A child’s sleep diary for a chosen period of up to 92 nights on A4 landscape, laid out like the clinic’s paper form, with who was on duty each night and the sleep hygiene notes, without the app’s navigation.',
    as: 'guardian',
    route: '/guardian/sleep-diary/print/:childId',
    path: (demo) => `/guardian/sleep-diary/print/${demo.childId}`,
    waitFor: '9 h 25 min',
  },
  {
    name: 'guardian-feelings',
    title: 'Feelings',
    description:
      'A child’s feelings check-ins over 14 days, each a colour, a face and a word on a morning-to-evening line, next to the medicine taken and the night before’s sleep; an 8-week summary, a day’s check-ins with edit and remove, logging an observation, reminder times, faces-only buttons and a read-only link for a doctor.',
    as: 'guardian',
    route: '/guardian/feelings',
    waitFor: 'Check-in settings',
  },
  {
    name: 'guardian-visit-summaries',
    title: 'Doctor visits',
    description:
      'Prepared doctor’s visits per child, newest first: each summary’s title, period, visit date, sections and how many share links are active.',
    as: 'guardian',
    route: '/guardian/visit-summaries',
    waitFor: 'Follow-up with Dr. Lund',
  },
  {
    name: 'guardian-visit-summary',
    title: 'Doctor visit summary',
    description:
      'One prepared visit: the report a doctor sees (the guardian’s questions, a week-by-week overview of sleep, doses and feelings, medicine adherence and effects by dose period, sleep averages and feelings by time of day), with edit, print, delete and share links.',
    as: 'guardian',
    route: '/guardian/visit-summaries/:childId/:summaryId',
    path: (demo) =>
      demo.visitSummaryId
        ? `/guardian/visit-summaries/${demo.childId}/${demo.visitSummaryId}`
        : null,
    waitFor: 'Questions and notes from home',
  },
  {
    name: 'guardian-visit-summary-print',
    title: 'Doctor visit summary printout',
    description: 'The visit summary on A4 portrait, without the app’s navigation.',
    as: 'guardian',
    route: '/guardian/visit-summaries/print/:childId/:summaryId',
    path: (demo) =>
      demo.visitSummaryId
        ? `/guardian/visit-summaries/print/${demo.childId}/${demo.visitSummaryId}`
        : null,
    waitFor: 'Questions and notes from home',
  },
  {
    name: 'guardian-transition-warnings',
    title: 'Heads-up before changes',
    description:
      'Per child, a countdown on the child’s screen before events, tasks, routines, packing lists and pickups: off until a guardian turns it on, then 15, 5 and 1 minute before by default, with the kinds of item, quiet hours and exceptions for single items.',
    as: 'guardian',
    route: '/guardian/transition-warnings',
    // Emil's settings: on, with an exception (Ida's are off). The page otherwise opens on whichever
    // child the API lists first.
    path: (demo) => `/guardian/transition-warnings?child=${demo.childId}`,
    waitFor: 'Football practice',
  },
  {
    name: 'guardian-first-then',
    title: 'First – Then',
    description:
      'A two-card board for one child: first the task, then what comes after. The current board as the child sees it, with Mark done, Undo and End, and a form for a new board from cards used before, today’s tasks or suggestions, with an optional time limit for the Then.',
    as: 'guardian',
    route: '/guardian/first-then',
    waitFor: 'Unlocked: time for iPad',
  },
  {
    name: 'guardian-house-rules',
    title: 'House rules',
    description:
      'The household’s rules in markdown, with who has read each one. A rule can be added, edited (a small fix keeps the children’s ticks), moved, removed, read together with a child, and printed.',
    as: 'guardian',
    route: '/guardian/house-rules',
    waitFor: 'Screen time',
  },
  {
    name: 'guardian-house-rules-print-group',
    title: 'House rules printout (household)',
    description: 'One household’s rules on an A4 page for the fridge.',
    as: 'guardian',
    route: '/guardian/house-rules/print/groups/:groupId',
    path: (demo) => `/guardian/house-rules/print/groups/${demo.groupId}`,
    waitFor: 'Screen time',
  },
  {
    name: 'guardian-house-rules-print-child',
    title: 'House rules printout (child)',
    description:
      'Everything one child is asked to keep: their personal rules, then every household they belong to.',
    as: 'guardian',
    route: '/guardian/house-rules/print/children/:childId',
    path: (demo) => `/guardian/house-rules/print/children/${demo.childId}`,
    waitFor: 'Just for Emil',
  },
  {
    name: 'guardian-pickup',
    title: 'Pickup & drop-off',
    description:
      'Who takes and fetches the child each day, and a private calendar link with the slots the guardian does themself.',
    as: 'guardian',
    route: '/guardian/pickup',
  },
  {
    name: 'guardian-night-duty',
    title: 'Night duty',
    description:
      'Who is on duty each night: the week ahead with changed nights marked, the fixed schedule they come from, and a private calendar link to the child’s nights.',
    as: 'guardian',
    route: '/guardian/night-duty',
    waitFor: 'Grandma Lis',
  },
  {
    name: 'guardian-babysitters',
    title: 'Babysitters',
    description:
      'Saved babysitters and nannies that any of a child’s guardians can plan for a pickup or drop-off.',
    as: 'guardian',
    route: '/guardian/babysitters',
    waitFor: 'Freja',
  },
  {
    name: 'guardian-work-locations',
    title: 'Work locations',
    description: 'Where each guardian works on which weekday, as a repeating pattern.',
    as: 'guardian',
    route: '/guardian/work-locations',
    waitFor: 'Home office',
  },
  {
    name: 'guardian-print',
    title: 'Print templates',
    description: 'Templates for a printable week plan.',
    as: 'guardian',
    route: '/guardian/print',
    waitFor: 'Edit template',
  },
  {
    name: 'guardian-print-template-editor',
    title: 'Print template editor',
    description: 'Choose which rows the printed week plan shows.',
    as: 'guardian',
    route: '/guardian/print/templates/:templateId',
    path: (demo) => `/guardian/print/templates/${demo.printTemplateId}`,
  },
  {
    name: 'guardian-print-sheet',
    title: 'Printable week plan',
    description: 'The week plan as it comes out on paper.',
    as: 'guardian',
    route: '/guardian/print/sheet/:templateId',
    path: (demo) => `/guardian/print/sheet/${demo.printTemplateId}?qr=1`,
  },
  {
    name: 'guardian-admin',
    title: 'Settings',
    description: 'Profile, children, groups, calendars and sharing.',
    as: 'guardian',
    route: '/guardian/admin',
    waitFor: 'Your profile',
  },
  {
    name: 'guardian-help',
    title: 'Help',
    description:
      'Every help topic on one page. The "?" button in the header opens the same help inline for the current page.',
    as: 'guardian',
    route: '/guardian/help',
    waitFor: 'How Buddy works',
  },
  {
    name: 'child-home',
    title: 'Child: today',
    description:
      "The child's own view of today's tasks and events. The routine under way shows how long is left of it and of the current step, with Start and Focus buttons. A packing list shows how much is packed and lets the child suggest something; in the evening tomorrow's list appears under “Pack for tomorrow”. The “How are you feeling?” card lights up at a reminder time until the child checks in.",
    as: 'child',
    route: '/child',
    clock: '07:10',
  },
  {
    name: 'child-focus',
    title: 'Child: one step at a time',
    description:
      'The focus view of a routine: one big disc showing how long is left of the current step, the step after it, and Done, Start and Pause. A guardian can turn the timers off per child.',
    as: 'child',
    route: '/child/focus/:itemId',
    path: (demo) => `/child/focus/${demo.morningRoutineItemId}`,
    waitFor: 'One step at a time',
    clock: '07:10',
  },
  {
    name: 'child-timer',
    title: 'Child: my timer',
    description:
      "The child's own timer, started from 2, 5, 10 or 15 minutes, and how every timer looks and sounds: circle or bar, size, colour, the minutes on or off, and a sound with a Listen button. Here Emil is three minutes into a 10-minute timer in the purple he picked.",
    as: 'child',
    route: '/child/timer',
    waitFor: 'How my timer looks',
    localStorage: (nowMs, today) => ({
      buddy_child_own_timer: JSON.stringify({
        date: today,
        budgetMs: 10 * 60_000,
        startedAtMs: nowMs - 3 * 60_000,
        pausedAtMs: null,
      }),
    }),
  },
  {
    name: 'child-homework',
    title: 'Child: homework',
    description:
      "The homework splitter: the child writes down tonight's homework and Buddy splits it into short focus chunks with breaks, using the lengths a guardian set. Here the child is four minutes into the second of three Maths chunks; a break with a break idea comes next.",
    as: 'child',
    route: '/child/homework',
    waitFor: 'Maths p. 12: 2 of 3',
    localStorage: (nowMs, today) => ({
      buddy_homework_session: JSON.stringify({
        date: today,
        parts: [
          { id: 'maths', title: 'Maths p. 12', estimateMinutes: 30 },
          { id: 'reading', title: 'Reading', estimateMinutes: 15 },
        ],
        chunks: { focusMinutes: 10, breakMinutes: 3 },
        steps: [
          { kind: 'focus', partId: 'maths', index: 1, of: 3, minutes: 10 },
          { kind: 'break', minutes: 3 },
          { kind: 'focus', partId: 'maths', index: 2, of: 3, minutes: 10 },
          { kind: 'break', minutes: 3 },
          { kind: 'focus', partId: 'maths', index: 3, of: 3, minutes: 10 },
          { kind: 'break', minutes: 3 },
          { kind: 'focus', partId: 'reading', index: 1, of: 2, minutes: 8 },
          { kind: 'break', minutes: 3 },
          { kind: 'focus', partId: 'reading', index: 2, of: 2, minutes: 7 },
        ],
        currentIndex: 2,
        startedAtMs: nowMs - 4 * 60_000,
        pausedAtMs: null,
      }),
    }),
  },
  {
    name: 'child-flash-cards',
    title: 'Child: flash cards',
    description:
      'The flash-card game: the child picks a set and a game length (cards and stars), flips each card and answers "I knew it" or "Not yet". Cards answered "Not yet" come back once at the end, and a finished game shows the stars earned. No timer.',
    as: 'child',
    route: '/child/homework/flash-cards',
    waitFor: 'Start',
  },
  {
    name: 'child-mealplan',
    title: 'Child: meal plan',
    description: "The child's view of the week's meals.",
    as: 'child',
    route: '/child/mealplan',
  },
  {
    name: 'child-calendar',
    title: 'Child: calendar',
    description: "The child's calendar.",
    as: 'child',
    route: '/child/calendar',
  },
  {
    name: 'child-rules',
    title: 'Child: our rules',
    description:
      'The child’s own rules and each household’s, with “New” and “Changed” on what they haven’t read, and an “I’ve read this” button.',
    as: 'child',
    route: '/child/rules',
    waitFor: 'Just for you',
  },
  {
    name: 'child-first-then',
    title: 'Child: First – Then',
    description:
      'The child’s First – Then board: Homework is done, so the iPad card is open with a disc counting down its 20 minutes, Not done yet for a mis-tap and All done to end the board.',
    as: 'child',
    route: '/child/first-then',
    waitFor: 'Now: iPad!',
  },
  {
    name: 'child-rewards',
    title: 'Child: rewards',
    description:
      'The child spends stars on the rewards a guardian set up. A request waits for a grown-up, and earlier answers are listed below.',
    as: 'child',
    route: '/child/rewards',
    waitFor: 'Waiting for a grown-up',
  },
  {
    name: 'invite-group',
    title: 'Group invite',
    description: 'What someone invited to a group sees before signing in.',
    as: 'anonymous',
    route: '/invite/:token',
    path: (demo) => (demo.groupInviteToken ? `/invite/${demo.groupInviteToken}` : null),
  },
  {
    name: 'invite-guardian',
    title: 'Guardian invite',
    description: 'What an invited co-guardian sees before signing in.',
    as: 'anonymous',
    route: '/guardian-invite/:token',
    path: (demo) =>
      demo.guardianInviteToken ? `/guardian-invite/${demo.guardianInviteToken}` : null,
  },
  {
    name: 'shared-sleep-diary',
    title: 'Shared sleep diary',
    description:
      'What a doctor sees from a share link, with no login: a printable 14-day table laid out like the clinic’s paper sleep registration.',
    as: 'anonymous',
    route: '/shared/sleep-diary/:token',
    path: (demo) =>
      demo.sleepDiaryShareToken
        ? `/shared/sleep-diary/${demo.sleepDiaryShareToken}?from=${demo.sharedRange.from}&to=${demo.sharedRange.to}`
        : null,
    waitFor: 'Sleep diary for Emil',
  },
  {
    name: 'shared-feelings',
    title: 'Shared feelings check-ins',
    description:
      'What a doctor sees from a feelings share link, with no login: the 14-day grid and a printable list of every check-in with its words and note.',
    as: 'anonymous',
    route: '/shared/feelings/:token',
    path: (demo) =>
      demo.feelingsShareToken
        ? `/shared/feelings/${demo.feelingsShareToken}?from=${demo.sharedRange.from}&to=${demo.sharedRange.to}`
        : null,
    waitFor: 'Feelings check-ins for Emil',
  },
  {
    name: 'shared-visit-summary',
    title: 'Shared doctor visit summary',
    description:
      'What a doctor sees from a visit summary link, with no login: the report for the period the family chose, printable on A4.',
    as: 'anonymous',
    route: '/shared/visit-summary/:token',
    path: (demo) =>
      demo.visitSummaryShareToken ? `/shared/visit-summary/${demo.visitSummaryShareToken}` : null,
    waitFor: 'Questions and notes from home',
  },
];

// Routes deliberately left out of the screenshots, each with the reason. Prefer adding a page
// above; only list a route here when it can't be captured with demo data.
export const UNCAPTURED_ROUTES: Readonly<Record<string, string>> = {
  '/verify-email/:token': 'Needs a fresh verification token from a real email-change flow.',
};
