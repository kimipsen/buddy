using buddy.Features.Calendars;
using buddy.Features.Users;
using buddy.IntegrationTests.Features.Calendars;
using buddy.IntegrationTests.Fixtures;

using Microsoft.Extensions.DependencyInjection;

using Xunit;

namespace buddy.IntegrationTests.SnapshotTests;

// Verifies the inline Marten snapshot (CalendarSnapshotProjection, schema "snapshots") stays
// exactly consistent with a full replay-from-events rehydration after a sequence of commands --
// the invariant docs/backend/analysis/event-stream-snapshots.md relies on to say events remain
// the single source of truth and the snapshot is just a derived, quicker-to-read cache of the
// same state.
[Collection(BuddyApiCollection.Name)]
public sealed class CalendarSnapshotTests(BuddyApiFixture fixture)
{
    [Fact]
    public async Task The_snapshot_matches_a_full_replay_after_several_commands()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Snapshot Check");

        var (_, _, memberId) = await fixture.CreateAuthenticatedUserAsync();

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Put.Json(new { Role = CalendarRole.Contributor }).ToUrl($"/calendars/{calendarId}/members/{memberId}");
            _.StatusCodeShouldBe(204);
        });

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Delete.Url($"/calendars/{calendarId}/members/{memberId}");
            _.StatusCodeShouldBe(204);
        });

        var calendars = fixture.Host.Services.GetRequiredService<ICalendarEventStore>();
        var id = new CalendarId(calendarId);

        var events = await calendars.ReadAsync(id, CancellationToken.None);
        var replayed = Calendar.Rehydrate(events);
        var snapshot = await calendars.FindSnapshotAsync(id, CancellationToken.None);

        Assert.NotNull(replayed);
        Assert.NotNull(snapshot);
        Assert.Equivalent(replayed, snapshot, strict: true);
    }

    // Tokens issued before Kind existed (no Kind in the event JSON) project as Everything and
    // still carry who issued them; a Kind-carrying event projects as written.
    [Fact]
    public async Task A_kind_less_legacy_token_projects_as_Everything_and_keeps_its_creator()
    {
        var (_, ownerToken, ownerId) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Legacy Tokens");
        var calendars = fixture.Host.Services.GetRequiredService<ICalendarEventStore>();
        var id = new CalendarId(calendarId);
        var owner = new UserId(ownerId);

        var legacyToken = IcalTokenId.New();
        var mineToken = IcalTokenId.New();
        var legacyJson = $$"""
            {"CalendarId":"{{calendarId}}","TokenId":"{{legacyToken.Value}}","TokenHash":"legacy-hash","IssuedBy":"{{ownerId}}","OccurredAt":"2025-01-01T12:00:00+00:00"}
            """;
        var legacy = System.Text.Json.JsonSerializer.Deserialize<IcalTokenIssued>(
            legacyJson, EventShapeTests.EventShapeTestSupport.CreateEventSerializerOptions())!;

        await calendars.AppendAsync(
            id,
            [
                legacy,
                new IcalTokenIssued(id, mineToken, "mine-hash", owner, IcalFeedKind.MineAndUnassigned, DateTimeOffset.UnixEpoch)
            ],
            CancellationToken.None);

        var replayed = Calendar.Rehydrate(await calendars.ReadAsync(id, CancellationToken.None));
        var snapshot = await calendars.FindSnapshotAsync(id, CancellationToken.None);

        Assert.NotNull(replayed);
        Assert.NotNull(snapshot);
        Assert.Equivalent(replayed, snapshot, strict: true);
        Assert.Equal(IcalFeedKind.Everything, snapshot.Tokens[legacyToken].Kind);
        Assert.Equal(owner, snapshot.Tokens[legacyToken].IssuedBy);
        Assert.Equal(IcalFeedKind.MineAndUnassigned, snapshot.Tokens[mineToken].Kind);
        Assert.Equal(owner, snapshot.Tokens[mineToken].IssuedBy);
    }
}
