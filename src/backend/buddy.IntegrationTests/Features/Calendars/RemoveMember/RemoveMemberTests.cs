using Alba;

using buddy.Features.Calendars;
using buddy.IntegrationTests.Fixtures;
using buddy.IntegrationTests.Meta;

using Xunit;

namespace buddy.IntegrationTests.Features.Calendars.RemoveMember;

[Collection(BuddyApiCollection.Name)]
public sealed class RemoveMemberTests(BuddyApiFixture fixture)
{
    [Fact]
    [CoversEndpoint("RemoveCalendarMember")]
    public async Task The_owner_can_remove_an_existing_member()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, _, memberId) = await fixture.CreateAuthenticatedUserAsync();

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Put.Json(new { Role = CalendarRole.Viewer }).ToUrl($"/calendars/{calendarId}/members/{memberId}");
            _.StatusCodeShouldBe(204);
        });

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Delete.Url($"/calendars/{calendarId}/members/{memberId}");
            _.StatusCodeShouldBe(204);
        });

        var calendar = await CalendarTestHelpers.GetCalendarAsync(fixture, ownerToken, calendarId);
        Assert.DoesNotContain(calendar.Members, m => m.UserId == memberId);
    }

    [Fact]
    public async Task The_owner_cannot_remove_themselves()
    {
        var (_, ownerToken, ownerId) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Delete.Url($"/calendars/{calendarId}/members/{ownerId}");
            _.StatusCodeShouldBe(403);
        });
    }

    private async Task<(string OwnerToken, Guid CalendarId, string MemberToken, Guid MemberId)> SharedCalendarAsync()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Contributor);

        return (ownerToken, calendarId, memberToken, memberId);
    }

    private async Task RemoveAsync(string ownerToken, Guid calendarId, Guid memberId) =>
        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Delete.Url($"/calendars/{calendarId}/members/{memberId}");
            _.StatusCodeShouldBe(204);
        });

    private async Task FeedStatusShouldBeAsync(Guid calendarId, string secret, int status) =>
        await fixture.Host.Scenario(_ =>
        {
            _.Get.Url($"/calendars/{calendarId}/ical/{secret}");
            _.StatusCodeShouldBe(status);
        });

    [Fact]
    public async Task Removing_a_member_revokes_all_their_feed_tokens_and_leaves_other_tokens_alone()
    {
        var (ownerToken, calendarId, memberToken, memberId) = await SharedCalendarAsync();
        var first = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);
        var second = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);
        var ownersToken = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, ownerToken, calendarId);
        var (_, otherToken, otherId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, otherId, CalendarRole.Viewer);
        var others = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, otherToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);

        await RemoveAsync(ownerToken, calendarId, memberId);

        await FeedStatusShouldBeAsync(calendarId, first.Token, 404);
        await FeedStatusShouldBeAsync(calendarId, second.Token, 404);
        await FeedStatusShouldBeAsync(calendarId, ownersToken.Token, 200);
        await FeedStatusShouldBeAsync(calendarId, others.Token, 200);
    }

    [Fact]
    public async Task Removing_a_member_revokes_a_legacy_everything_token_they_issued()
    {
        var (ownerToken, calendarId, _, memberId) = await SharedCalendarAsync();
        var (_, secret) = await CalendarTestHelpers.AppendLegacyIcalTokenIssuedAsync(fixture, calendarId, memberId);
        await FeedStatusShouldBeAsync(calendarId, secret, 200);

        await RemoveAsync(ownerToken, calendarId, memberId);

        await FeedStatusShouldBeAsync(calendarId, secret, 404);
    }

    [Fact]
    public async Task Removing_someone_who_is_not_a_member_changes_nothing()
    {
        var (ownerToken, calendarId, _, _) = await SharedCalendarAsync();
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, ownerToken, calendarId);
        var (_, _, strangerId) = await fixture.CreateAuthenticatedUserAsync();

        await RemoveAsync(ownerToken, calendarId, strangerId);

        await FeedStatusShouldBeAsync(calendarId, issued.Token, 200);
    }
}
