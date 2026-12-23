using Alba;

using buddy.Features.Calendars;
using buddy.Features.Groups;
using buddy.IntegrationTests.Features.Groups;
using buddy.IntegrationTests.Fixtures;

using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Time.Testing;

using Xunit;

namespace buddy.IntegrationTests.Features.Calendars.GetIcalFeed;

// MineAndUnassigned feeds: filtered occurrences, and the backstop that ends a feed once its creator
// can no longer view the calendar. Byte-identity runs on a host with a fixed clock (DTSTAMP).
[Collection(BuddyApiCollection.Name)]
public sealed class GetIcalFeedMineTests(BuddyApiFixture fixture)
{
    private static readonly FakeTimeProvider Clock = new(new DateTimeOffset(2026, 6, 1, 8, 0, 0, TimeSpan.Zero));

    private Task<IAlbaHost> ClockHost() => fixture.SharedHostAsync(
        "calendars-clock",
        new Dictionary<string, string?>(),
        services => services.Replace(ServiceDescriptor.Singleton<TimeProvider>(Clock)));

    private async Task<string> FeedAsync(Guid calendarId, string secret, int status = 200, IAlbaHost? host = null)
    {
        var response = await (host ?? fixture.Host).Scenario(_ =>
        {
            _.Get.Url($"/calendars/{calendarId}/ical/{secret}");
            _.StatusCodeShouldBe(status);
        });

        return response.ReadAsText();
    }

    private async Task<(string OwnerToken, Guid OwnerId, Guid CalendarId, string MemberToken, Guid MemberId)> ContributorAsync()
    {
        var (_, ownerToken, ownerId) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Contributor);

        return (ownerToken, ownerId, calendarId, memberToken, memberId);
    }

    [Fact]
    public async Task A_mine_feed_has_events_my_tasks_and_unassigned_tasks_but_not_other_peoples_tasks()
    {
        var (ownerToken, ownerId, calendarId, memberToken, memberId) = await ContributorAsync();
        await CalendarTestHelpers.CreateEventAsync(fixture, ownerToken, calendarId, "EventAlways");
        await CalendarTestHelpers.CreateTaskAsync(fixture, ownerToken, calendarId, "TaskMine", assignedTo: memberId);
        await CalendarTestHelpers.CreateTaskAsync(fixture, ownerToken, calendarId, "TaskNobody");
        await CalendarTestHelpers.CreateTaskAsync(fixture, ownerToken, calendarId, "TaskOwners", assignedTo: ownerId);
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);

        var ics = await FeedAsync(calendarId, issued.Token);

        Assert.Contains("EventAlways", ics);
        Assert.Contains("TaskMine", ics);
        Assert.Contains("TaskNobody", ics);
        Assert.DoesNotContain("TaskOwners", ics);
    }

    [Fact]
    public async Task A_group_derived_members_mine_feed_stops_when_they_leave_the_group_while_the_token_is_still_listed()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var groupId = await GroupTestHelpers.CreateGroupAsync(fixture, ownerToken, "Household");
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared", groupId);
        var (member, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await GroupTestHelpers.AddMemberAsync(fixture, ownerToken, groupId, memberToken, member.Email, GroupRole.Member);
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);
        await FeedAsync(calendarId, issued.Token);

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Delete.Url($"/groups/{groupId}/members/{memberId}");
            _.StatusCodeShouldBe(204);
        });

        await FeedAsync(calendarId, issued.Token, 404);
    }

    [Fact]
    public async Task A_mine_feed_of_an_explicit_member_keeps_working_after_they_leave_the_group()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var groupId = await GroupTestHelpers.CreateGroupAsync(fixture, ownerToken, "Household");
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared", groupId);
        var (member, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await GroupTestHelpers.AddMemberAsync(fixture, ownerToken, groupId, memberToken, member.Email, GroupRole.Member);
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Viewer);
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Delete.Url($"/groups/{groupId}/members/{memberId}");
            _.StatusCodeShouldBe(204);
        });

        await FeedAsync(calendarId, issued.Token);
    }

    [Fact]
    public async Task A_kind_less_stored_token_serves_the_same_bytes_as_an_everything_token()
    {
        var (_, ownerToken, ownerId) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Legacy");
        await CalendarTestHelpers.CreateEventAsync(fixture, ownerToken, calendarId, "LegacyEvent");
        await CalendarTestHelpers.CreateTaskAsync(fixture, ownerToken, calendarId, "LegacyTask", assignedTo: ownerId);
        await CalendarTestHelpers.CreateTaskAsync(fixture, ownerToken, calendarId, "LegacyOpen");
        var everything = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, ownerToken, calendarId);
        var (_, legacySecret) = await CalendarTestHelpers.AppendLegacyIcalTokenIssuedAsync(fixture, calendarId, ownerId);
        var host = await ClockHost();

        var expected = await FeedAsync(calendarId, everything.Token, host: host);
        var legacy = await FeedAsync(calendarId, legacySecret, host: host);

        // IcalFeedWriter.Write is unchanged: the two feeds differ only by the filter, which an
        // Everything (or kind-less, defaulting to Everything) token skips.
        Assert.Equal(expected, legacy);
        Assert.Contains("LegacyTask", legacy);
    }
}
