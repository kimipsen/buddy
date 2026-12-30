using Alba;

using buddy.Common.Security;

using buddy.Features.Calendars;
using buddy.Features.Users;
using buddy.IntegrationTests.Features.Groups;
using buddy.IntegrationTests.Fixtures;

using Marten;

using Microsoft.Extensions.DependencyInjection;

namespace buddy.IntegrationTests.Features.Calendars;

internal static class CalendarTestHelpers
{
    public const string DefaultTimeZone = "Europe/Copenhagen";

    // "Today" as the calendars the tests create see it (DefaultTimeZone). Use this, not
    // DateTime.UtcNow, for dates the API compares against the calendar's local date: around
    // midnight the UTC date and the Copenhagen date differ.
    public static DateOnly CalendarToday()
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById(DefaultTimeZone);

        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, zone).Date);
    }

    // GroupId is required by CreateCalendar; when a test doesn't care which group owns the
    // calendar (most of them -- they're really testing calendar behavior, not group ownership),
    // this transparently stands up a throwaway group with ownerToken as its Owner. The group's
    // default CalendarPermissionPolicy maps GroupRole.Owner -> CalendarRole.Owner, so ownerToken
    // resolves to CalendarRole.Owner exactly as it did for a pre-refactor personally-owned
    // calendar -- every existing call site keeps working unchanged.
    public static async Task<Guid> CreateCalendarAsync(BuddyApiFixture fixture, string ownerToken, string name, Guid? groupId = null)
    {
        var resolvedGroupId = groupId ?? await GroupTestHelpers.CreateGroupAsync(fixture, ownerToken, $"{name} group");

        var response = await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Post.Json(new { Name = name, TimeZoneId = DefaultTimeZone, GroupId = resolvedGroupId }).ToUrl("/calendars/");
            _.StatusCodeShouldBeOk();
        });

        return response.ReadAsJson<CalendarResponseDto>().Id;
    }

    public static async Task<CalendarResponseDto> GetCalendarAsync(BuddyApiFixture fixture, string token, Guid calendarId)
    {
        var response = await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Get.Url($"/calendars/{calendarId}");
            _.StatusCodeShouldBeOk();
        });

        return response.ReadAsJson<CalendarResponseDto>();
    }

    public static async Task<CalendarItemDto?> CreateEventAsync(
        BuddyApiFixture fixture, string token, Guid calendarId, string title = "Standup",
        DateOnly? date = null, int expectedStatus = 200, bool isAllDay = false, int[]? alarms = null)
    {
        var day = date ?? DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1);
        var endDay = isAllDay ? day.AddDays(1) : day;

        var response = await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Post.Json(new
            {
                Title = title,
                Icon = "calendar",
                Color = "#00ff00",
                Schedule = new
                {
                    Kind = (int)CalendarItemKind.Event,
                    StartsAt = new { Date = day, Time = isAllDay ? TimeOnly.MinValue : new TimeOnly(9, 0) },
                    EndsAt = new { Date = endDay, Time = isAllDay ? TimeOnly.MinValue : new TimeOnly(9, 30) },
                    IsAllDay = isAllDay
                },
                Alarms = alarms
            }).ToUrl($"/calendars/{calendarId}/items");
            _.StatusCodeShouldBe(expectedStatus);
        });

        return expectedStatus == 200 ? response.ReadAsJson<CalendarItemDto>() : null;
    }

    public static async Task<CalendarItemDto?> CreateTaskAsync(
        BuddyApiFixture fixture, string token, Guid calendarId, string title = "File taxes",
        DateOnly? dueDate = null, RecurrenceRuleRequest? recurrence = null, int expectedStatus = 200, bool isAllDay = false,
        Guid? assignedTo = null, int[]? alarms = null)
    {
        var day = dueDate ?? DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1);

        var response = await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Post.Json(new
            {
                Title = title,
                Icon = "task",
                Color = "#ff0000",
                Recurrence = recurrence,
                Schedule = new
                {
                    Kind = (int)CalendarItemKind.Task,
                    DueDate = new { Date = day, Time = isAllDay ? TimeOnly.MinValue : new TimeOnly(17, 0) },
                    IsAllDay = isAllDay,
                    AssignedTo = assignedTo
                },
                Alarms = alarms
            }).ToUrl($"/calendars/{calendarId}/items");
            _.StatusCodeShouldBe(expectedStatus);
        });

        return expectedStatus == 200 ? response.ReadAsJson<CalendarItemDto>() : null;
    }

    public static async Task<OccurrenceSkipResponseDto?> SetOccurrenceSkipAsync(
        BuddyApiFixture fixture, string token, Guid calendarId, Guid itemId, DateOnly date, bool isSkipped, int expectedStatus = 200)
    {
        var response = await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Patch.Json(new { Date = date, IsSkipped = isSkipped }).ToUrl($"/calendars/{calendarId}/items/{itemId}/skip");
            _.StatusCodeShouldBe(expectedStatus);
        });

        return expectedStatus == 200 ? response.ReadAsJson<OccurrenceSkipResponseDto>() : null;
    }

    public static async Task<CalendarItemDto?> ScheduleTaskFromTemplateAsync(
        BuddyApiFixture fixture, string token, Guid calendarId, Guid taskTemplateId, string title = "Morning routine",
        DateOnly? startDate = null, TimeOnly? startTime = null, RecurrenceRuleRequest? recurrence = null,
        Guid? assignedTo = null, int expectedStatus = 200, int[]? alarms = null)
    {
        var day = startDate ?? DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1);
        var time = startTime ?? new TimeOnly(7, 0);

        var response = await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Post.Json(new
            {
                TaskTemplateId = taskTemplateId,
                StartDate = day,
                StartTime = time,
                Recurrence = recurrence,
                AssignedTo = assignedTo,
                Title = title,
                Icon = "task",
                Color = "#ff0000",
                Alarms = alarms
            }).ToUrl($"/calendars/{calendarId}/items/from-template");
            _.StatusCodeShouldBe(expectedStatus);
        });

        return expectedStatus == 200 ? response.ReadAsJson<CalendarItemDto>() : null;
    }

    public static async Task<AssignableMemberDto[]> ListAssignableMembersAsync(BuddyApiFixture fixture, string token, Guid calendarId, int expectedStatus = 200)
    {
        var response = await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Get.Url($"/calendars/{calendarId}/assignable-members");
            _.StatusCodeShouldBe(expectedStatus);
        });

        return expectedStatus == 200 ? response.ReadAsJson<AssignableMemberDto[]>() : [];
    }

    public const string EverythingKind = "Everything";
    public const string MineAndUnassignedKind = "MineAndUnassigned";

    public static async Task<IcalTokenResponseDto> CreateIcalTokenAsync(BuddyApiFixture fixture, string token, Guid calendarId, string kind = EverythingKind)
    {
        var response = await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {token}");
            _.Post.Json(new { Kind = kind }).ToUrl($"/calendars/{calendarId}/ical-tokens");
            _.StatusCodeShouldBeOk();
        });

        return response.ReadAsJson<IcalTokenResponseDto>();
    }

    // Grants memberId an explicit role on the calendar (owner token required).
    public static async Task SetMemberRoleAsync(BuddyApiFixture fixture, string ownerToken, Guid calendarId, Guid memberId, CalendarRole role)
    {
        await fixture.Host.Scenario(_ =>
        {
            _.WithRequestHeader("Authorization", $"Bearer {ownerToken}");
            _.Put.Json(new { Role = role }).ToUrl($"/calendars/{calendarId}/members/{memberId}");
            _.StatusCodeShouldBe(204);
        });
    }

    // A token as stored before IcalTokenIssued had a Kind: appended through the event store, then the
    // 'Kind' property is stripped from calendars.mt_events (the inline snapshot is left alone).
    // Returns the secret to put in the feed URL.
    public static async Task<(Guid TokenId, string Secret)> AppendLegacyIcalTokenIssuedAsync(BuddyApiFixture fixture, Guid calendarId, Guid issuedBy)
    {
        var (secret, hash) = ShareSecret.Generate();
        var id = new CalendarId(calendarId);
        var tokenId = IcalTokenId.New();

        var calendars = fixture.Host.Services.GetRequiredService<ICalendarEventStore>();
        await calendars.AppendAsync(
            id,
            [new IcalTokenIssued(id, tokenId, hash, new UserId(issuedBy), IcalFeedKind.Everything, DateTimeOffset.UtcNow)],
            CancellationToken.None);

        var store = fixture.Host.Services.GetRequiredService<ICalendarsStore>();
        await using var session = store.LightweightSession();
        session.QueueSqlCommand("update calendars.mt_events set data = data - 'Kind' where data ->> 'TokenId' = ?", tokenId.Value.ToString());
        await session.SaveChangesAsync();

        return (tokenId.Value, secret);
    }
}
