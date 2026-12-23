using System.Text.Json;
using System.Text.Json.Nodes;

using buddy.Features.Calendars;
using buddy.Features.Groups;
using buddy.Features.Users;

using Xunit;

namespace buddy.IntegrationTests.EventShapeTests;

public sealed class CalendarEventShapeTests
{
    private static readonly CalendarId FixedCalendarId = new(Guid.Parse("00000000-0000-0000-0000-000000000020"));
    private static readonly CalendarItemId FixedItemId = new(Guid.Parse("00000000-0000-0000-0000-000000000030"));
    private static readonly IcalTokenId FixedTokenId = new(Guid.Parse("00000000-0000-0000-0000-000000000040"));
    private static readonly GroupId FixedGroupId = new(Guid.Parse("00000000-0000-0000-0000-000000000010"));
    private static readonly UserId FixedUserId = new(Guid.Parse("00000000-0000-0000-0000-000000000001"));
    private static readonly UserId OtherUserId = new(Guid.Parse("00000000-0000-0000-0000-000000000002"));
    private static readonly DateTimeOffset FixedInstant = new(2025, 1, 1, 12, 0, 0, TimeSpan.Zero);
    private static readonly TimeZoneId FixedTimeZone = TimeZoneId.New("Europe/Copenhagen");

    private static readonly StartsAt FixedStartsAt = new(new DateOnly(2025, 6, 1), new TimeOnly(9, 0));
    private static readonly EndsAt FixedEndsAt = new(new DateOnly(2025, 6, 1), new TimeOnly(9, 30));
    private static readonly DueDate FixedDueDate = new(new DateOnly(2025, 6, 1), new TimeOnly(17, 0), IsAllDay: false);
    private static readonly Period FixedPeriod = Period.TryCreate(FixedStartsAt, FixedEndsAt, isAllDay: false) is PeriodValidationResult.Valid(var period)
        ? period
        : throw new InvalidOperationException();

    // All-day: StartsAt/EndsAt at local midnight, EndsAt.Date exclusive (see
    // docs/backend/analysis/calendar-all-day-items.md) -- a single all-day day on 2025-06-01.
    private static readonly StartsAt FixedAllDayStartsAt = new(new DateOnly(2025, 6, 1), TimeOnly.MinValue);
    private static readonly EndsAt FixedAllDayEndsAt = new(new DateOnly(2025, 6, 2), TimeOnly.MinValue);
    private static readonly DueDate FixedAllDayDueDate = new(new DateOnly(2025, 6, 1), TimeOnly.MinValue, IsAllDay: true);
    private static readonly Period FixedAllDayPeriod = Period.TryCreate(FixedAllDayStartsAt, FixedAllDayEndsAt, isAllDay: true) is PeriodValidationResult.Valid(var allDayPeriod)
        ? allDayPeriod
        : throw new InvalidOperationException();

    // -- Calendar-level events (ICalendarEventStore / MartenCalendarEventStore) --

    [Fact]
    public void CalendarCreatedForGroup() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new CalendarCreatedForGroup(FixedCalendarId, FixedGroupId, "Team Calendar", Icon.New("star"), FixedTimeZone, FixedInstant),
        "Calendars/CalendarCreatedForGroup.json");

    [Fact]
    public void CalendarIconChanged() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new CalendarIconChanged(FixedCalendarId, Icon.New("star"), FixedUserId, FixedInstant),
        "Calendars/CalendarIconChanged.json");

    [Fact]
    public void CalendarDeleted() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new CalendarDeleted(FixedCalendarId, FixedUserId, FixedInstant),
        "Calendars/CalendarDeleted.json");

    [Fact]
    public void MemberRoleGranted() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new MemberRoleGranted(FixedCalendarId, OtherUserId, CalendarRole.Contributor, FixedUserId, FixedInstant),
        "Calendars/MemberRoleGranted.json");

    [Fact]
    public void MemberRoleRevoked() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new MemberRoleRevoked(FixedCalendarId, OtherUserId, FixedUserId, FixedInstant),
        "Calendars/MemberRoleRevoked.json");

    [Fact]
    public void IcalTokenIssued() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new IcalTokenIssued(FixedCalendarId, FixedTokenId, "sha256-hash-of-token", FixedUserId, IcalFeedKind.MineAndUnassigned, FixedInstant),
        "Calendars/IcalTokenIssued.json");

    [Fact]
    public void IcalTokenIssued_Everything() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new IcalTokenIssued(FixedCalendarId, FixedTokenId, "sha256-hash-of-token", FixedUserId, IcalFeedKind.Everything, FixedInstant),
        "Calendars/IcalTokenIssued_Everything.json");

    // Events written before Kind existed have no "Kind" property: they must read back as
    // Everything (the enum's zero value), the behavior those tokens always had.
    [Fact]
    public void An_IcalTokenIssued_without_a_kind_reads_back_as_Everything() =>
        EventShapeTestSupport.AssertGoldenFileReadsBackAs(
            new IcalTokenIssued(FixedCalendarId, FixedTokenId, "sha256-hash-of-token", FixedUserId, IcalFeedKind.Everything, FixedInstant),
            "Calendars/IcalTokenIssued_Legacy.json");

    [Fact]
    public void A_calendar_replayed_with_a_kind_less_token_event_keeps_an_Everything_token_with_its_creator()
    {
        var legacy = EventShapeTestSupport.ReadGoldenFile<IcalTokenIssued>("Calendars/IcalTokenIssued_Legacy.json");
        var calendar = Calendar.Replay(
        [
            new CalendarCreatedForGroup(FixedCalendarId, FixedGroupId, "Team Calendar", Icon.New("star"), FixedTimeZone, FixedInstant),
            legacy
        ]);

        var token = Assert.Single(calendar.Tokens).Value;
        Assert.Equal(IcalFeedKind.Everything, token.Kind);
        Assert.Equal(FixedUserId, token.IssuedBy);
    }

    [Fact]
    public void RevocationsFor_returns_one_revocation_per_token_the_member_issued_whatever_its_kind()
    {
        var otherToken = new IcalTokenId(Guid.Parse("00000000-0000-0000-0000-000000000041"));
        var thirdToken = new IcalTokenId(Guid.Parse("00000000-0000-0000-0000-000000000042"));
        var calendar = Calendar.Replay(
        [
            new CalendarCreatedForGroup(FixedCalendarId, FixedGroupId, "Team Calendar", Icon.New("star"), FixedTimeZone, FixedInstant),
            new IcalTokenIssued(FixedCalendarId, FixedTokenId, "h1", FixedUserId, IcalFeedKind.Everything, FixedInstant),
            new IcalTokenIssued(FixedCalendarId, otherToken, "h2", FixedUserId, IcalFeedKind.MineAndUnassigned, FixedInstant),
            new IcalTokenIssued(FixedCalendarId, thirdToken, "h3", OtherUserId, IcalFeedKind.Everything, FixedInstant)
        ]);

        var revocations = calendar.RevocationsFor(FixedUserId, OtherUserId, FixedInstant).ToList();

        Assert.Equal(2, revocations.Count);
        Assert.Contains(revocations, r => r.TokenId == FixedTokenId);
        Assert.Contains(revocations, r => r.TokenId == otherToken);
        Assert.All(revocations, r =>
        {
            Assert.Equal(FixedCalendarId, r.CalendarId);
            Assert.Equal(OtherUserId, r.RevokedBy);
            Assert.Equal(FixedInstant, r.OccurredAt);
        });
        Assert.Empty(calendar.RevocationsFor(new UserId(Guid.NewGuid()), OtherUserId, FixedInstant));
    }

    [Fact]
    public void IcalTokenRevoked() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new IcalTokenRevoked(FixedCalendarId, FixedTokenId, FixedUserId, FixedInstant),
        "Calendars/IcalTokenRevoked.json");

    // -- Item-level events (ICalendarItemEventStore / MartenCalendarItemEventStore) --

    [Fact]
    public void EventItemCreated() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new EventItemCreated(FixedItemId, FixedCalendarId, FixedUserId, "Standup", Icon.New("calendar"), Color.New("#00ff00"), FixedPeriod, new Recurrence.OneOff(), FixedInstant),
        "Calendars/EventItemCreated.json");

    [Fact]
    public void EventItemCreated_AllDay() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new EventItemCreated(FixedItemId, FixedCalendarId, FixedUserId, "Trip", Icon.New("calendar"), Color.New("#00ff00"), FixedAllDayPeriod, new Recurrence.OneOff(), FixedInstant),
        "Calendars/EventItemCreated_AllDay.json");

    [Fact]
    public void TaskItemCreated() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new TaskItemCreated(FixedItemId, FixedCalendarId, FixedUserId, "File taxes", Icon.New("task"), Color.New("#ff0000"), FixedDueDate, new Recurrence.OneOff(), FixedInstant, AssignedTo: null),
        "Calendars/TaskItemCreated.json");

    [Fact]
    public void TaskItemCreated_AllDay() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new TaskItemCreated(FixedItemId, FixedCalendarId, FixedUserId, "Anniversary", Icon.New("task"), Color.New("#ff0000"), FixedAllDayDueDate, new Recurrence.OneOff(), FixedInstant, AssignedTo: null),
        "Calendars/TaskItemCreated_AllDay.json");

    [Fact]
    public void TemplateTaskItemCreated() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new TemplateTaskItemCreated(
            FixedItemId, FixedCalendarId, FixedUserId, "Morning routine", Icon.New("task"), Color.New("#ff0000"), FixedDueDate, new Recurrence.OneOff(), FixedInstant,
            AssignedTo: OtherUserId, TaskTemplateId: Guid.Parse("00000000-0000-0000-0000-000000000050")),
        "Calendars/TemplateTaskItemCreated.json");

    [Fact]
    public void EventItemCreated_WithAlarms() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new EventItemCreated(
            FixedItemId, FixedCalendarId, FixedUserId, "Dentist", Icon.New("calendar"), Color.New("#00ff00"), FixedPeriod, new Recurrence.OneOff(), FixedInstant,
            ItemAlarms.From([-1440, -120])),
        "Calendars/EventItemCreated_WithAlarms.json");

    [Fact]
    public void TaskItemCreated_WithAlarms() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new TaskItemCreated(
            FixedItemId, FixedCalendarId, FixedUserId, "Anniversary", Icon.New("task"), Color.New("#ff0000"), FixedAllDayDueDate, new Recurrence.OneOff(), FixedInstant,
            AssignedTo: null, ItemAlarms.From([540, -360])),
        "Calendars/TaskItemCreated_WithAlarms.json");

    [Fact]
    public void ItemAlarmsUpdated() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new ItemAlarmsUpdated(FixedItemId, ItemAlarms.None, ItemAlarms.From([-120, -1440]), FixedUserId, FixedInstant),
        "Calendars/ItemAlarmsUpdated.json");

    // History written before alarms existed has no "Alarms" on the creation event, and a snapshot
    // row written then has none on the item: both read back as no alarms
    // (docs/backend/analysis/calendar-item-alarms.md, Existing snapshots).
    [Fact]
    public void A_creation_event_written_before_alarms_existed_reads_back_with_no_alarms()
    {
        var options = EventShapeTestSupport.CreateEventSerializerOptions();
        var json = JsonNode.Parse(JsonSerializer.Serialize(
            new EventItemCreated(FixedItemId, FixedCalendarId, FixedUserId, "Standup", Icon.New("calendar"), Color.New("#00ff00"), FixedPeriod, new Recurrence.OneOff(), FixedInstant),
            options))!.AsObject();
        json.Remove("Alarms");

        var created = JsonSerializer.Deserialize<EventItemCreated>(json.ToJsonString(), options)!;

        Assert.Null(created.Alarms);
        Assert.Equal(ItemAlarms.None, CalendarItem.Start(created).Alarms);
    }

    [Fact]
    public void A_snapshot_written_before_alarms_existed_reads_back_with_no_alarms()
    {
        // The snapshot store's options: the event options plus ItemScheduleJsonConverter.
        var options = EventShapeTestSupport.CreateEventSerializerOptions();
        options.Converters.Add(new ItemScheduleJsonConverter());
        var item = CalendarItem.Start(new EventItemCreated(
            FixedItemId, FixedCalendarId, FixedUserId, "Standup", Icon.New("calendar"), Color.New("#00ff00"), FixedPeriod, new Recurrence.OneOff(), FixedInstant,
            ItemAlarms.From([-60])));
        var json = JsonNode.Parse(JsonSerializer.Serialize(item, options))!.AsObject();
        Assert.True(json.Remove("Alarms"));

        var read = JsonSerializer.Deserialize<CalendarItem>(json.ToJsonString(), options)!;

        Assert.Equal(ItemAlarms.None, read.Alarms);
        Assert.Equal(ItemAlarms.From([-30]), CalendarItem.Advance(read, new ItemAlarmsUpdated(FixedItemId, read.Alarms, ItemAlarms.From([-30]), FixedUserId, FixedInstant)).Alarms);
    }

    [Fact]
    public void ItemDetailsUpdated() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new ItemDetailsUpdated(
            FixedItemId,
            new ItemDetails("Standup", Icon.New("calendar"), Color.New("#00ff00")),
            new ItemDetails("Renamed", Icon.New("star"), Color.New("#123456")),
            FixedUserId,
            FixedInstant),
        "Calendars/ItemDetailsUpdated.json");

    [Fact]
    public void EventRescheduled() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new EventRescheduled(FixedItemId, FixedPeriod, FixedPeriod, FixedUserId, FixedInstant),
        "Calendars/EventRescheduled.json");

    [Fact]
    public void TaskRescheduled() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new TaskRescheduled(FixedItemId, FixedDueDate, FixedDueDate, FixedUserId, FixedInstant),
        "Calendars/TaskRescheduled.json");

    [Fact]
    public void RecurrenceUpdated() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new RecurrenceUpdated(FixedItemId, new Recurrence.OneOff(), new Recurrence.Repeating(RecurrenceFrequency.Weekly, 1, new RecurrenceEnd.Never()), FixedUserId, FixedInstant),
        "Calendars/RecurrenceUpdated.json");

    [Fact]
    public void RecurrenceUpdated_ToAnEndDate() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new RecurrenceUpdated(
            FixedItemId,
            new Recurrence.Repeating(RecurrenceFrequency.Weekly, 1, new RecurrenceEnd.Never()),
            new Recurrence.Repeating(RecurrenceFrequency.Monthly, 2, new RecurrenceEnd.On(new DateOnly(2025, 12, 31))),
            FixedUserId,
            FixedInstant),
        "Calendars/RecurrenceUpdated_ToAnEndDate.json");

    [Fact]
    public void RecurrenceUpdated_ToAnEndDate_ReadsBack() => EventShapeTestSupport.AssertGoldenFileReadsBackAs(
        new RecurrenceUpdated(
            FixedItemId,
            new Recurrence.Repeating(RecurrenceFrequency.Weekly, 1, new RecurrenceEnd.Never()),
            new Recurrence.Repeating(RecurrenceFrequency.Monthly, 2, new RecurrenceEnd.On(new DateOnly(2025, 12, 31))),
            FixedUserId,
            FixedInstant),
        "Calendars/RecurrenceUpdated_ToAnEndDate.json");

    // Weekdays is written only when it filters; RecurrenceUpdated.json (written without it) must
    // still read back with no weekday filter.
    [Fact]
    public void RecurrenceUpdated_ReadsBack() => EventShapeTestSupport.AssertGoldenFileReadsBackAs(
        new RecurrenceUpdated(FixedItemId, new Recurrence.OneOff(), new Recurrence.Repeating(RecurrenceFrequency.Weekly, 1, new RecurrenceEnd.Never(), Weekdays.None), FixedUserId, FixedInstant),
        "Calendars/RecurrenceUpdated.json");

    [Fact]
    public void RecurrenceUpdated_ToWeekdays() => EventShapeTestSupport.AssertMatchesGoldenFile(RecurrenceUpdatedToWeekdays, "Calendars/RecurrenceUpdated_ToWeekdays.json");

    [Fact]
    public void RecurrenceUpdated_ToWeekdays_ReadsBack() => EventShapeTestSupport.AssertGoldenFileReadsBackAs(RecurrenceUpdatedToWeekdays, "Calendars/RecurrenceUpdated_ToWeekdays.json");

    [Fact]
    public void TaskCompletionChanged() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new TaskCompletionChanged(FixedItemId, new DateOnly(2025, 6, 1), false, true, FixedUserId, FixedInstant, new CompletionTarget.WholeTask()),
        "Calendars/TaskCompletionChanged.json");

    [Fact]
    public void TaskCompletionChanged_ForSubtask() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new TaskCompletionChanged(
            FixedItemId, new DateOnly(2025, 6, 1), false, true, FixedUserId, FixedInstant,
            new CompletionTarget.Subtask(Guid.Parse("00000000-0000-0000-0000-000000000060"))),
        "Calendars/TaskCompletionChanged_ForSubtask.json");

    [Fact]
    public void TaskCompletionChanged_ForSubtask_ReadsBack() => EventShapeTestSupport.AssertGoldenFileReadsBackAs(
        new TaskCompletionChanged(
            FixedItemId, new DateOnly(2025, 6, 1), false, true, FixedUserId, FixedInstant,
            new CompletionTarget.Subtask(Guid.Parse("00000000-0000-0000-0000-000000000060"))),
        "Calendars/TaskCompletionChanged_ForSubtask.json");

    [Fact]
    public void OccurrenceSkipChanged() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new OccurrenceSkipChanged(FixedItemId, new DateOnly(2025, 6, 1), false, true, FixedUserId, FixedInstant),
        "Calendars/OccurrenceSkipChanged.json");

    [Fact]
    public void ItemDeleted() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new ItemDeleted(FixedItemId, FixedUserId, FixedInstant),
        "Calendars/ItemDeleted.json");

    [Fact]
    public void CalendarTransferredToGroup() => EventShapeTestSupport.AssertMatchesGoldenFile(
        new CalendarTransferredToGroup(FixedCalendarId, FixedGroupId, FixedUserId, FixedInstant),
        "Calendars/CalendarTransferredToGroup.json");

    private static readonly RecurrenceUpdated RecurrenceUpdatedToWeekdays = new(
        FixedItemId,
        new Recurrence.Repeating(RecurrenceFrequency.Daily, 1, new RecurrenceEnd.Never()),
        new Recurrence.Repeating(RecurrenceFrequency.Daily, 1, new RecurrenceEnd.Never(), Weekdays.Sunday | Weekdays.Monday | Weekdays.Wednesday),
        FixedUserId,
        FixedInstant);
}
