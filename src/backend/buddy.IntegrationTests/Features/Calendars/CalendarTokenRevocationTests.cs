using buddy.Features.Calendars;
using buddy.Features.Users;
using buddy.IntegrationTests.Features.Groups;
using buddy.IntegrationTests.Fixtures;

using Microsoft.Extensions.DependencyInjection;

using Xunit;

namespace buddy.IntegrationTests.Features.Calendars;

// Feed tokens end with the access of the person who made them: erasure, a transfer to another
// group, and the legacy-event helper that other tests rely on.
[Collection(BuddyApiCollection.Name)]
public sealed class CalendarTokenRevocationTests(BuddyApiFixture fixture)
{
    private async Task FeedStatusShouldBeAsync(Guid calendarId, string secret, int status) =>
        await fixture.Host.Scenario(_ =>
        {
            _.Get.Url($"/calendars/{calendarId}/ical/{secret}");
            _.StatusCodeShouldBe(status);
        });

    [Fact]
    public async Task The_legacy_helper_stores_a_kind_less_event_that_reads_back_as_everything()
    {
        var (_, ownerToken, ownerId) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Legacy");

        var (tokenId, _) = await CalendarTestHelpers.AppendLegacyIcalTokenIssuedAsync(fixture, calendarId, ownerId);

        var calendars = fixture.Host.Services.GetRequiredService<ICalendarEventStore>();
        var calendar = Calendar.Rehydrate(await calendars.ReadAsync(new CalendarId(calendarId), CancellationToken.None))!;
        var token = calendar.Tokens[new IcalTokenId(tokenId)];
        Assert.Equal(IcalFeedKind.Everything, token.Kind);
        Assert.Equal(new UserId(ownerId), token.IssuedBy);
    }

    [Fact]
    public async Task Erasing_an_explicit_member_revokes_their_feed_tokens()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Contributor);
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);
        var ownersToken = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, ownerToken, calendarId);

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {memberToken}");
            _.Delete.Url("/users/me");
            _.StatusCodeShouldBe(204);
        });

        await FeedStatusShouldBeAsync(calendarId, issued.Token, 404);
        await FeedStatusShouldBeAsync(calendarId, ownersToken.Token, 200);
    }

    [Fact]
    public async Task Erasing_a_group_only_member_ends_their_mine_feed_through_the_backstop()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var groupId = await GroupTestHelpers.CreateGroupAsync(fixture, ownerToken, "Household");
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared", groupId);
        var (member, memberToken, _) = await fixture.CreateAuthenticatedUserAsync();
        await GroupTestHelpers.AddMemberAsync(fixture, ownerToken, groupId, memberToken, member.Email, buddy.Features.Groups.GroupRole.Member);
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);
        await FeedStatusShouldBeAsync(calendarId, issued.Token, 200);

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {memberToken}");
            _.Delete.Url("/users/me");
            _.StatusCodeShouldBe(204);
        });

        await FeedStatusShouldBeAsync(calendarId, issued.Token, 404);
    }

    [Fact]
    public async Task Moving_a_calendar_to_a_group_the_creator_is_not_in_ends_their_group_derived_mine_feed()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var groupA = await GroupTestHelpers.CreateGroupAsync(fixture, ownerToken, "Old group");
        var groupB = await GroupTestHelpers.CreateGroupAsync(fixture, ownerToken, "New group");
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Moving", groupA);
        var (member, memberToken, _) = await fixture.CreateAuthenticatedUserAsync();
        await GroupTestHelpers.AddMemberAsync(fixture, ownerToken, groupA, memberToken, member.Email, buddy.Features.Groups.GroupRole.Member);
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);
        await FeedStatusShouldBeAsync(calendarId, issued.Token, 200);

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Put.Url($"/calendars/{calendarId}/group/{groupB}");
            _.StatusCodeShouldBe(204);
        });

        await FeedStatusShouldBeAsync(calendarId, issued.Token, 404);
    }
}
