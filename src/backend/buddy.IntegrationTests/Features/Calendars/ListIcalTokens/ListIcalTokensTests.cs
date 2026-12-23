using Alba;

using buddy.Features.Calendars;
using buddy.IntegrationTests.Fixtures;
using buddy.IntegrationTests.Meta;

using Xunit;

namespace buddy.IntegrationTests.Features.Calendars.ListIcalTokens;

[Collection(BuddyApiCollection.Name)]
public sealed class ListIcalTokensTests(BuddyApiFixture fixture)
{
    [Fact]
    [CoversEndpoint("ListCalendarIcalTokens")]
    public async Task The_owner_can_list_issued_tokens_without_seeing_their_secret_value()
    {
        var (_, token, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, token, "Personal");
        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, token, calendarId);
        var mine = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, token, calendarId, CalendarTestHelpers.MineAndUnassignedKind);

        var tokens = await ListAsync(token, calendarId, 200);

        Assert.Equal(CalendarTestHelpers.EverythingKind, Assert.Single(tokens, t => t.TokenId == issued.TokenId).Kind);
        Assert.Equal(CalendarTestHelpers.MineAndUnassignedKind, Assert.Single(tokens, t => t.TokenId == mine.TokenId).Kind);
    }

    [Fact]
    public async Task The_owner_does_not_see_a_members_token_and_a_member_does_not_see_the_owners()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Viewer);
        var ownerIssued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, ownerToken, calendarId);
        var memberIssued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);

        var ownerSees = await ListAsync(ownerToken, calendarId, 200);
        var memberSees = await ListAsync(memberToken, calendarId, 200);

        Assert.Equal(ownerIssued.TokenId, Assert.Single(ownerSees).TokenId);
        Assert.Equal(memberIssued.TokenId, Assert.Single(memberSees).TokenId);
    }

    [Fact]
    public async Task A_user_without_access_gets_not_found()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Private");
        var (_, strangerToken, _) = await fixture.CreateAuthenticatedUserAsync();

        await ListAsync(strangerToken, calendarId, 404);
    }

    private async Task<List<IcalTokenSummaryDto>> ListAsync(string token, Guid calendarId, int expectedStatus)
    {
        var response = await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Get.Url($"/calendars/{calendarId}/ical-tokens");
            _.StatusCodeShouldBe(expectedStatus);
        });

        return expectedStatus == 200 ? response.ReadAsJson<List<IcalTokenSummaryDto>>() : [];
    }
}
