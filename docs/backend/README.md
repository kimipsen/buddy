# Backend

Backend documentation for the Buddy API.

## Start here

- [Users flow](users/flow.md)
- [Calendars flow](calendars/flow.md)
- [Groups flow](groups/flow.md)
- [Guardians flow](guardians/flow.md)
- [Medicines flow](medicines/flow.md)
- [Mealplans flow](mealplans/flow.md)
- [Pickups flow](pickups/flow.md)
- [Babysitters flow](babysitters/flow.md)
- [Work locations flow](work-locations/flow.md)
- [Night duty flow](night-duty/flow.md)
- [Print templates flow](print-templates/flow.md)
- [Task Library flow](task-library/flow.md)
- [Progress flow](progress/flow.md)
- [Sleep diary flow](sleep-diary/flow.md)
- [Transition warnings flow](transition-warnings/flow.md)
- [Feelings flow](feelings/flow.md)
- [First–Then flow](first-then/flow.md)
- [Flash cards flow](flash-cards/flow.md)
- [House rules flow](house-rules/flow.md)
- [Visit summaries flow](visit-summaries/flow.md)
- [Glossary](glossary.md)
- [HTTP status code semantics](http-status-codes.md)
- [Health checks and observability](observability.md)

## Design analysis and decision records

These documents capture the domain decisions that are easy to lose during
implementation and are therefore worth reading before changing the backend
model or permissions logic.

- [Aggregate roots and their relationships](analysis/aggregate-roots.md)
- [Backend domain model diagram](analysis/domain-model-diagram.md)
- [Group-owned calendars and permissions](analysis/group-owned-calendars-and-permissions.md)
- [All-day calendar items](analysis/calendar-all-day-items.md)
- [Calendar item alarms](analysis/calendar-item-alarms.md)
- [Weekday recurrence rules](analysis/recurrence-weekdays.md)
- [Integration testing strategy](analysis/integration-testing-strategy.md)
- [Mutation testing strategy](analysis/mutation-testing-strategy.md)
- [Performance and load testing with k6](analysis/load-testing-k6.md)
- [Backend unit tests as the primary test source](analysis/backend-unit-tests.md)
- [Validation rules](analysis/validation-rules.md)
- [Eliminating avoidable nulls](analysis/eliminate-nulls.md)
- [Child accounts and guardian/parent roles](analysis/child-accounts-and-guardian-roles.md)
- [Medicine schedules](analysis/medicine-schedules.md)
- [Meal plans](analysis/mealplans.md)
- [GDPR: erasure, export and data minimization](analysis/gdpr-data-protection.md)
- [Group-shared meal plans](analysis/group-owned-mealplans.md)
- [Meal plan iCal feed](analysis/mealplan-ical-feed.md)
- [Pickup iCal feed](analysis/pickup-ical-feed.md)
- [Calendar iCal feed: mine + unassigned](analysis/calendar-ical-feed-mine-and-unassigned.md)
- [Importing historical meal plans](analysis/mealplan-import.md)
- [AI assistant meal filter](analysis/ai-assistant-meal-filter.md)
- [Eating-out meals](analysis/eating-out-meals.md)
- [Mealie integration](analysis/mealie-integration.md)
- [Conditional GET with ETags](analysis/conditional-get-etags.md)
- [Rate limiting](analysis/rate-limiting.md)
- [Pickup and drop-off schedules](analysis/pickup-schedules.md)
- [Guardian-managed child language](analysis/child-language-settings.md)
- [Calling names for guardians](analysis/guardian-calling-names.md)
- [Guardian-managed child time zone](analysis/child-timezone-settings.md)
- [Gamified progress](analysis/gamified-progress.md)
- [Configurable goal posts for progress](analysis/configurable-goal-posts.md)
- [Reward redemption for progress](analysis/reward-redemption.md)
- [Week plan print templates](analysis/week-plan-print-templates.md)
- [Guardian work locations](analysis/work-locations.md)
- [Babysitters](analysis/babysitters.md)
- [Client-ready OpenAPI documents](analysis/openapi-client-contract.md)
- [Feature flags](analysis/feature-flags.md)
- [House rules](analysis/house-rules.md)
- [House rules publishing](analysis/house-rules-publishing.md)
- [Social stories](analysis/social-stories.md)
- [First–Then board](analysis/first-then-board.md)
- [Flash cards](analysis/flash-cards.md)
- [Update check](analysis/update-check.md)
- [Mobile app and push notifications](analysis/mobile-app-and-notifications.md)
- [Transition warnings](analysis/transition-warnings.md)
- [Feelings check-in](analysis/feelings-check-in.md)
- [Packing checklists](analysis/packing-checklists.md)
- [Medicine effect and side-effect notes](analysis/medicine-effect-notes.md)
- [Doctor visit summary](analysis/doctor-visit-summary.md)
- [Leaving medicines out of the effect summary](analysis/medicine-effect-inclusion.md)
- [Skipping single occurrences](analysis/skip-occurrences.md)
- [Publishing Docker images on GitHub](analysis/publish-docker-images.md)
- [SBOM generation for builds](analysis/sbom-generation.md)
- [Night duty](analysis/night-duty.md)
- [Night duty iCal feed](analysis/night-duty-ical-feed.md)
- [MCP server](analysis/mcp-server.md)

## Current focus areas

The backend is centered on core concepts including:

- user identity and guardian relationships
- shared calendar permissions
- event-sourced aggregates
- medicine schedules for child routines
- meal planning and family meal libraries
- pickup and drop-off scheduling
- reusable task routines and timed subtasks

If you are making a behavioral or authorization change, check the relevant
analysis document or flow doc before changing the implementation.
