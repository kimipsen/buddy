using Alba;

using buddy.Features.Calendars;
using buddy.IntegrationTests.Fixtures;
using buddy.IntegrationTests.Meta;

using Xunit;

namespace buddy.IntegrationTests.Features.Calendars.RevokeIcalToken;

[Collection(BuddyApiCollection.Name)]
public sealed class RevokeIcalTokenTests(BuddyApiFixture fixture)
{
    [Fact]
    [CoversEndpoint("RevokeCalendarIcalToken")]
    public async Task Revoking_a_token_makes_its_feed_stop_working()
    {
        var (_, token, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, token, "Personal");
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, token, calendarId);

        await RevokeAsync(token, calendarId, issued.TokenId, 204);

        await FeedStatusShouldBeAsync(calendarId, issued.Token, 404);
    }

    [Fact]
    public async Task A_member_can_revoke_their_own_token()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Viewer);
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);

        await RevokeAsync(memberToken, calendarId, issued.TokenId, 204);

        await FeedStatusShouldBeAsync(calendarId, issued.Token, 404);
    }

    [Fact]
    public async Task The_owner_cannot_revoke_a_members_token()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Contributor);
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);

        await RevokeAsync(ownerToken, calendarId, issued.TokenId, 404);

        await FeedStatusShouldBeAsync(calendarId, issued.Token, 200);
    }

    [Fact]
    public async Task A_member_cannot_revoke_the_owners_token()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Contributor);
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, ownerToken, calendarId);

        await RevokeAsync(memberToken, calendarId, issued.TokenId, 404);

        await FeedStatusShouldBeAsync(calendarId, issued.Token, 200);
    }

    [Fact]
    public async Task Revoking_an_unknown_token_is_not_found_and_a_second_revoke_too()
    {
        var (_, token, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, token, "Personal");
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, token, calendarId);

        await RevokeAsync(token, calendarId, Guid.NewGuid(), 404);
        await RevokeAsync(token, calendarId, issued.TokenId, 204);
        await RevokeAsync(token, calendarId, issued.TokenId, 404);
    }

    [Fact]
    public async Task An_unknown_token_and_someone_elses_token_produce_the_identical_not_found_body()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Contributor);
        var ownersToken = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, ownerToken, calendarId);

        var unknown = await RevokeAsync(memberToken, calendarId, Guid.NewGuid(), 404);
        var notYours = await RevokeAsync(memberToken, calendarId, ownersToken.TokenId, 404);

        Assert.Equal(await unknown.ReadAsTextAsync(), await notYours.ReadAsTextAsync());
        Assert.Equal(unknown.Context.Response.ContentType, notYours.Context.Response.ContentType);
    }

    [Fact]
    public async Task A_user_without_access_gets_not_found()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Private");
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, ownerToken, calendarId);
        var (_, strangerToken, _) = await fixture.CreateAuthenticatedUserAsync();

        await RevokeAsync(strangerToken, calendarId, issued.TokenId, 404);

        await FeedStatusShouldBeAsync(calendarId, issued.Token, 200);
    }

    private async Task<IScenarioResult> RevokeAsync(string token, Guid calendarId, Guid tokenId, int expectedStatus) =>
        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Delete.Url($"/calendars/{calendarId}/ical-tokens/{tokenId}");
            _.StatusCodeShouldBe(expectedStatus);
        });

    private async Task FeedStatusShouldBeAsync(Guid calendarId, string secret, int expectedStatus) =>
        await fixture.Host.Scenario(_ =>
        {
            _.Get.Url($"/calendars/{calendarId}/ical/{secret}");
            _.StatusCodeShouldBe(expectedStatus);
        });
}
