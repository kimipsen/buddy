# Calendar iCal feed: mine + unassigned

Status: Implemented (issue #256). An iCal token on a calendar now has a **kind**, `Everything` or
`MineAndUnassigned`, and every member with view access can subscribe, not only the owner. The slices
`CreateIcalToken`, `ListIcalTokens`, `RevokeIcalToken` and the anonymous `GetIcalFeed` in
`Features/Calendars` changed; `IcalFeedFilter` applies the kind; `RemoveMember` and the account
eraser revoke a user's tokens; the owner's panel in manage calendars has a kind picker and the
Manage calendars has a **Subscribe** panel for every viewable calendar, whatever the role (issue #273
moved it there from the calendar page, which now links to it).

## Context

`GET /calendars/{id}/ical/{token}` ([calendars flow](../calendars/flow.md),
[`GetIcalFeed`](../../../src/backend/buddy/Features/Calendars/GetIcalFeed/GetIcalFeed.Handler.cs))
returned every event and task of the calendar, and only the owner could create, list or revoke
tokens. A co-guardian with tasks assigned to them could not subscribe at all, and an owner could not
give a subscriber just their own tasks.

The sibling feeds ([meal plan](mealplan-ical-feed.md), [pickup](pickup-ical-feed.md),
[night duty](night-duty-ical-feed.md)) are untouched. The filter is written so they can reuse it
later.

## Requirements

1. Two kinds per token, chosen at creation: **Everything** (today's feed) and **Mine + unassigned**
   (all events, tasks assigned to the token's creator, tasks with no assignee).
2. "Me" is the token's creator (`IcalTokenIssued.IssuedBy`), not the signed-in user: the feed stays
   anonymous.
3. Tasks assigned to a child of the creator are not included. Routine subtasks follow the routine's
   assignee.
4. An **Everything** feed is byte-identical to the old feed. Old tokens, whose events carry no kind,
   are **Everything**.
5. Create takes a kind. Owners may pick either; Contributors and Viewers only
   **Mine + unassigned** (`403` otherwise); no view access is `404`.
6. List returns only the caller's own tokens with their kind; revoke only the caller's own, owners
   included.
7. Removing a member (`MemberRoleRevoked`) or erasing an account revokes that user's tokens for the
   calendar.
8. A **Mine + unassigned** feed returns `404` when its creator no longer has view access, even if the
   token was not revoked (a group membership change has no calendar hook).
9. Manage calendars (owners) gets a kind picker, **Everything** preselected, and a kind label per
   token; Manage calendars also gets a **Subscribe** panel per viewable calendar (first built on the guardian
   calendar page, moved by issue #273). en and da strings.

## Decisions

| #   | Open point                                          | Decision                                                                                                                                                                          |
| --- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Status for "no view access" on create, list, revoke | `404` (`CalendarAccess.NotFound` from `CheckView`), so a private calendar can't be told from a missing one                                                                        |
| D2  | Revoking someone else's token                       | `404`, the same body as an unknown token id; a `403` would confirm the id exists                                                                                                  |
| D3  | Unknown token id on revoke                          | `404` (was an idempotent `204`), to match D2. A repeated revoke of your own token is `404` too; the frontend reloads the list after a revoke, so it never sends the same id twice |
| D4  | Auto-revoke mechanism                               | Append `IcalTokenRevoked` events in the same `AppendAsync` as `MemberRoleRevoked`; don't drop tokens in `Calendar.Advance`, so replaying old events changes nothing               |
| D5  | Which tokens auto-revoke                            | Every token with `IssuedBy == member`, whatever its kind, legacy tokens included                                                                                                  |
| D6  | Missing `kind` in the create body                   | `400`. `Everything` is the enum's zero value only so old events deserialize safely; making it the default for an empty body would be a fail-open for owners                       |
| D7  | Kind type                                           | `enum IcalFeedKind { Everything = 0, MineAndUnassigned = 1 }`, stored as a string, in `Calendars/Types/IcalFeedKind.cs`                                                           |
| D8  | Where the filter lives                              | `Calendars/IcalFeedFilter.Apply(token, occurrences)`; `Everything` returns the input untouched, so that feed is byte-identical by construction                                    |
| D9  | Backstop group reads                                | `CalendarAuthorization.CheckView(calendar, token.IssuedBy, groups, ct)` once per request, only for `MineAndUnassigned` tokens                                                     |
| D10 | Subscribe action location                           | A shared `calendar-subscribe-panel` in Manage calendars, one per viewable calendar, reusing `IcalSubscribeLinks`; the agenda only links to `#manage-calendars` (issue #273)       |

## Behaviour changes

- Owners no longer see other users' tokens in the list.
- Revoking an unknown token id (or one that isn't yours) is `404`, not `204`.
- `POST /calendars/{id}/ical-tokens` requires a body, `{ "kind": "Everything" | "MineAndUnassigned" }`.
  A stale browser tab that posts no body gets `415` or `400` until it reloads.

## Risks

- **Rollback fails open.** Once `MineAndUnassigned` tokens exist, older code ignores the kind and
  would serve the full feed on those URLs. There is no feature flag; the mitigation is a runbook
  line in [deploy/README.md](../../../deploy/README.md#8-rollback): revoke every `MineAndUnassigned`
  token before rolling back.
- **Accepted race.** A token issued between the read and the append of a member removal stays live;
  the feed backstop (requirement 8) covers a member who has lost group access too.
- **Not covered.** `Everything` tokens of an owner who later loses ownership keep working (follow-up).
  Tasks assigned to the creator's children stay excluded.
- **Anonymous endpoint cost.** A `MineAndUnassigned` request does one extra group read. The
  `IcalFeedPolicy` rate limit stays.

## Testing

Alba tests in `buddy.IntegrationTests/Features/Calendars` for create (both kinds and every role),
list and revoke isolation, auto-revoke on removal and erasure, the feed content and the `404`
backstop, plus event-shape and snapshot tests for the old and new `IcalTokenIssued`. Vitest specs for
the service, the manage-calendars picker and labels, and `calendar-subscribe-panel`. Playwright
(`e2e/calendar-ical-and-transfer.spec.ts`) has a Contributor subscribing with **Mine + unassigned**
and a feed that leaves out a task assigned to someone else. The documentation screenshots show the
Subscribe panel and a kind label on the manage-calendars page.

## Estimate

|                  |                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Complexity       | Medium -- five backend slices and a new event field, a snapshot change, two frontend screens, generated contracts and docs; no new infrastructure |
| Single developer | 2 to 3 days                                                                                                                                       |
| AI agent         | 3 to 5 hours, including tests, the review loop and screenshots                                                                                    |
