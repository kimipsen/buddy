# A page for creating calendar tasks and events

Status: Implemented (issue #274). The create form moved off the agenda to `/guardian/calendar/new`.

## Goal

The agenda at `/guardian/calendar` used to hold the whole create form (kind, calendar, title, icon,
colour, dates, recurrence, alarms, assignee, template mode) next to the week, day or month it
displayed. On a phone the form pushed the agenda out of sight, and the agenda component carried
about 500 lines of form state. Creating an item now has its own page, and the agenda only links to it.
This replaces the create-form part of
[Creating events and seeing them across every accessible calendar](calendar-agenda-and-event-creation.md);
editing, rescheduling, completing and deleting stay on the agenda.

## Behaviour

- **Route.** `calendar/new` under the guardian routes
  ([`guardian.routes.ts`](../../../src/frontend/buddy/src/app/features/guardian/guardian.routes.ts)),
  help topic `calendar`, component
  [`GuardianCalendarNew`](../../../src/frontend/buddy/src/app/features/guardian/calendar/new-item/new-item.ts).
- **Entry points.** A toolbar link on the agenda and a floating **+** button on phones. Both carry
  the current view and period as query parameters, so the new item starts on the day the guardian
  was looking at.
- **Agenda state in the URL.** The agenda keeps its view (`day`, `workweek`, `week`, `month`) and
  anchor date in the query string
  ([`calendar-period.ts`](../../../src/frontend/buddy/src/app/features/guardian/calendar/calendar-period.ts)).
  Invalid values are ignored. That is what makes the round trip work: **Save** and **Cancel** go back
  to `/guardian/calendar` with the same parameters.
- **Save and add another.** Creates the item, keeps the kind, calendar and date, clears the rest,
  shows a confirmation naming the item and focuses the title field.
- **Same form as before.** Event or task, calendar picker limited to Owner and Contributor roles,
  all-day, recurrence with weekdays, alarms, assignee and the task library template mode. The request
  bodies are unchanged.

## What did not change

No backend, OpenAPI or event change (NFR1): `git diff --stat -- src/backend docs/backend/openapi` is
empty. The form uses the same `CalendarsService.createItem` call and the same validation messages.
The backend still resolves the caller's role on every write, so the calendar filter stays an
ergonomic filter and not the security boundary.

## Tests

- Vitest: `new-item.spec.ts` (the create-form specs moved from `agenda.spec.ts`, plus the redirect,
  Save and add another and query-parameter cases) and `calendar-period.spec.ts`.
- Playwright: `e2e/calendar-create-page.spec.ts`; the other calendar specs create items through the
  page via `e2e/support/guardian-data.ts`.
- Screenshots: `guardian-calendar-new` in `screenshots/pages.ts` (waits for _Save and add another_).

## Estimate

|                  |                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Complexity       | Medium -- no backend change, but a large form and its 1,600 lines of specs move, and nine e2e specs change how they create items |
| Single developer | 2-3 days                                                                                                                         |
| AI agent         | 2-3 hours, plus about 1 hour of human review (mostly the phone layout and the e2e run)                                           |
