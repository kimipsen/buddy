using Alba;

using buddy.Common;
using buddy.Features.Calendars;
using buddy.Features.Groups;
using buddy.IntegrationTests.Features.Groups;
using buddy.IntegrationTests.Fixtures;
using buddy.IntegrationTests.Meta;

using Xunit;

namespace buddy.IntegrationTests.Features.Calendars.CreateIcalToken;

[Collection(BuddyApiCollection.Name)]
public sealed class CreateIcalTokenTests(BuddyApiFixture fixture)
{
    [Fact]
    [CoversEndpoint("CreateCalendarIcalToken")]
    public async Task The_owner_can_issue_a_subscription_token()
    {
        var (_, token, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, token, "Personal");

        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, token, calendarId);

        Assert.NotEmpty(issued.Token);
        Assert.Contains(issued.Token, issued.SubscriptionPath);
    }

    [Fact]
    public async Task The_owner_can_issue_a_mine_and_unassigned_token()
    {
        var (_, token, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, token, "Personal");

        var issued = await CalendarTestHelpers.CreateIcalTokenAsync(fixture, token, calendarId, CalendarTestHelpers.MineAndUnassignedKind);

        Assert.NotEmpty(issued.Token);
    }

    [Theory]
    [InlineData(CalendarRole.Contributor)]
    [InlineData(CalendarRole.Viewer)]
    public async Task A_member_can_issue_a_mine_and_unassigned_token_but_not_an_everything_token(CalendarRole role)
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, role);

        await PostAsync(memberToken, calendarId, new { Kind = CalendarTestHelpers.EverythingKind }, 403);
        await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);
    }

    [Fact]
    public async Task A_group_derived_member_can_issue_a_mine_and_unassigned_token()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var groupId = await GroupTestHelpers.CreateGroupAsync(fixture, ownerToken, "Family");
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared", groupId);
        var (member, memberToken, _) = await fixture.CreateAuthenticatedUserAsync();
        await GroupTestHelpers.AddMemberAsync(fixture, ownerToken, groupId, memberToken, member.Email, GroupRole.Member);

        await CalendarTestHelpers.CreateIcalTokenAsync(fixture, memberToken, calendarId, CalendarTestHelpers.MineAndUnassignedKind);
    }

    [Theory]
    [InlineData(CalendarTestHelpers.EverythingKind)]
    [InlineData(CalendarTestHelpers.MineAndUnassignedKind)]
    public async Task A_user_without_access_gets_not_found_for_either_kind(string kind)
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Private");
        var (_, strangerToken, _) = await fixture.CreateAuthenticatedUserAsync();

        await PostAsync(strangerToken, calendarId, new { Kind = kind }, 404);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"kind\":null}")]
    [InlineData("null")]
    [InlineData("99")]
    [InlineData("{\"kind\":99}")]
    public async Task A_missing_null_or_undefined_kind_is_a_validation_error(string rawBody)
    {
        var (_, token, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, token, "Personal");

        var response = await PostRawAsync(token, calendarId, rawBody, 400);

        Assert.Equal("validation_error", response.ReadAsJson<ErrorEnvelope>().Code);
    }

    [Fact]
    public async Task An_empty_json_body_is_a_validation_error()
    {
        var (_, token, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, token, "Personal");

        var response = await PostRawAsync(token, calendarId, "", 400);

        Assert.Equal("validation_error", response.ReadAsJson<ErrorEnvelope>().Code);
    }

    // A client with no body and no Content-Type at all (a stale pre-change SPA tab) is turned away
    // by the framework's media-type check before binding: 415, not the validator's 400. Either way
    // no token is issued.
    [Fact]
    public async Task A_request_with_no_body_and_no_content_type_issues_nothing()
    {
        var (_, token, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, token, "Personal");

        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Post.Url($"/calendars/{calendarId}/ical-tokens");
            _.StatusCodeShouldBe(415);
        });
    }

    [Fact]
    public async Task The_numeric_value_one_is_accepted_as_mine_and_unassigned()
    {
        var (_, ownerToken, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, ownerToken, "Shared");
        var (_, memberToken, memberId) = await fixture.CreateAuthenticatedUserAsync();
        await CalendarTestHelpers.SetMemberRoleAsync(fixture, ownerToken, calendarId, memberId, CalendarRole.Viewer);

        // A member may only issue MineAndUnassigned, so a 200 proves 1 bound to that kind.
        await PostRawAsync(memberToken, calendarId, "{\"kind\":1}", 200);
    }

    [Theory]
    [InlineData("{\"kind\":\"Nonsense\"}")]
    [InlineData("this is not json")]
    public async Task An_unknown_kind_string_or_a_non_json_body_is_a_bad_request(string rawBody)
    {
        var (_, token, _) = await fixture.CreateAuthenticatedUserAsync();
        var calendarId = await CalendarTestHelpers.CreateCalendarAsync(fixture, token, "Personal");

        var response = await PostRawAsync(token, calendarId, rawBody, 400);

        Assert.NotNull(response.ReadAsJson<ErrorEnvelope>());
    }

    private async Task<IScenarioResult> PostAsync(string token, Guid calendarId, object body, int expectedStatus) =>
        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Post.Json(body).ToUrl($"/calendars/{calendarId}/ical-tokens");
            _.StatusCodeShouldBe(expectedStatus);
        });

    private async Task<IScenarioResult> PostRawAsync(string token, Guid calendarId, string rawBody, int expectedStatus) =>
        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Post.Text(rawBody).ToUrl($"/calendars/{calendarId}/ical-tokens");
            _.WithRequestHeader("Content-Type", "application/json");
            _.StatusCodeShouldBe(expectedStatus);
        });
}
