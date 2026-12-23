using buddy.Features.Calendars;
using buddy.Features.Groups;
using buddy.Features.Users;
using buddy.IntegrationTests.Features.Calendars;
using buddy.IntegrationTests.Features.Groups;
using buddy.IntegrationTests.Fixtures;

using Marten;

using Microsoft.Extensions.DependencyInjection;

using Xunit;

namespace buddy.IntegrationTests.SnapshotTests;

// Backfill: a stream with no snapshot row (one that predates its projection, or a lost/corrupt
// row) gets one back from Marten's projection rebuild, which is what `task db:snapshots:rebuild`
// and `buddy projections rebuild --store <uri>` run. See "Backfilling existing streams" in
// docs/backend/analysis/event-stream-snapshots.md.
[Collection(BuddyApiCollection.Name)]
public sealed class SnapshotRebuildTests(BuddyApiFixture fixture)
{
    private static readonly TimeSpan RebuildTimeout = TimeSpan.FromMinutes(1);

    [Fact]
    public async Task A_missing_snapshot_is_restored_by_a_rebuild_and_matches_a_full_replay()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var groupId = await GroupTestHelpers.CreateGroupAsync(fixture, ownerToken, "Rebuild Check");
        var id = new GroupId(groupId);

        var store = fixture.Host.Services.GetRequiredService<IGroupsStore>();
        await using (var session = store.LightweightSession())
        {
            session.Delete<GroupSnapshot>(groupId);
            await session.SaveChangesAsync();
        }

        var groups = fixture.Host.Services.GetRequiredService<IGroupEventStore>();
        Assert.Null(await groups.FindSnapshotAsync(id, CancellationToken.None));

        using var daemon = await store.BuildProjectionDaemonAsync();
        await daemon.RebuildProjectionAsync<GroupSnapshotProjection>(RebuildTimeout, CancellationToken.None);

        var replayed = Group.Rehydrate(await groups.ReadAsync(id, CancellationToken.None));
        var snapshot = await groups.FindSnapshotAsync(id, CancellationToken.None);

        Assert.NotNull(replayed);
        Assert.NotNull(snapshot);
        Assert.Equivalent(replayed, snapshot, strict: true);
    }

    // Old-shape token events (no Kind) go in, the rebuilt calendar snapshot has Kind = Everything
    // and keeps IssuedBy (docs: requirement 9 of #256).
    [Fact]
    public async Task A_rebuilt_calendar_snapshot_has_the_creator_and_kind_of_legacy_and_new_tokens()
    {
        var (_, ownerToken, ownerId) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Rebuild Tokens");
        var id = new CalendarId(calendarId);
        var owner = new UserId(ownerId);
        var legacyToken = IcalTokenId.New();
        var mineToken = IcalTokenId.New();

        var legacy = System.Text.Json.JsonSerializer.Deserialize<IcalTokenIssued>(
            $$"""{"CalendarId":"{{calendarId}}","TokenId":"{{legacyToken.Value}}","TokenHash":"legacy-hash","IssuedBy":"{{ownerId}}","OccurredAt":"2025-01-01T12:00:00+00:00"}""",
            EventShapeTests.EventShapeTestSupport.CreateEventSerializerOptions())!;

        var calendars = fixture.Host.Services.GetRequiredService<ICalendarEventStore>();
        await calendars.AppendAsync(
            id,
            [legacy, new IcalTokenIssued(id, mineToken, "mine-hash", owner, IcalFeedKind.MineAndUnassigned, DateTimeOffset.UnixEpoch)],
            CancellationToken.None);

        var store = fixture.Host.Services.GetRequiredService<ICalendarsStore>();
        await using (var session = store.LightweightSession())
        {
            session.Delete<CalendarSnapshot>(calendarId);
            await session.SaveChangesAsync();
        }

        using var daemon = await store.BuildProjectionDaemonAsync();
        await daemon.RebuildProjectionAsync<CalendarSnapshotProjection>(RebuildTimeout, CancellationToken.None);

        var snapshot = await calendars.FindSnapshotAsync(id, CancellationToken.None);

        Assert.NotNull(snapshot);
        Assert.Equal(IcalFeedKind.Everything, snapshot.Tokens[legacyToken].Kind);
        Assert.Equal(owner, snapshot.Tokens[legacyToken].IssuedBy);
        Assert.Equal(IcalFeedKind.MineAndUnassigned, snapshot.Tokens[mineToken].Kind);
        Assert.Equal(owner, snapshot.Tokens[mineToken].IssuedBy);
    }

    // Every registered projection, in every store, over whatever streams the test run has written
    // so far: catches a projection that inline appends accept but a rebuild can't replay.
    [Fact]
    public async Task Every_snapshot_projection_in_every_store_can_be_rebuilt()
    {
        var stores = typeof(Program).Assembly.GetTypes()
            .Where(t => t.IsInterface && typeof(IDocumentStore).IsAssignableFrom(t))
            .Select(t => (IDocumentStore)fixture.Host.Services.GetRequiredService(t))
            .ToList();

        var rebuilt = new List<string>();
        foreach (var store in stores)
        {
            var projections = store.Options.Events.Projections().Select(p => p.Name).ToList();
            if (projections.Count == 0)
            {
                continue;
            }

            using var daemon = await store.BuildProjectionDaemonAsync();
            foreach (var projection in projections)
            {
                await daemon.RebuildProjectionAsync(projection, RebuildTimeout, CancellationToken.None);
                rebuilt.Add(projection);
            }
        }

        Assert.Contains("GroupSnapshot", rebuilt);
        Assert.Contains("UserSnapshot", rebuilt);
    }
}
