using buddy.Common.Security;
using buddy.Common;
using buddy.Features.Groups;
using buddy.Features.TaskLibrary;

namespace buddy.Features.Calendars;

public static class GetIcalFeedHandler
{
    // A rolling window, not "all occurrences ever" -- calendar clients periodically refetch a
    // subscription feed, so this only needs to cover what's relevant right now. Keeps expansion
    // work bounded regardless of how far back a calendar goes or how far a recurrence reaches.
    private static readonly TimeSpan LookBehind = TimeSpan.FromDays(90);
    private static readonly TimeSpan LookAhead = TimeSpan.FromDays(365);

    public static async Task<Result<string>> Handle(
        GetIcalFeed query,
        ICalendarEventStore calendars,
        ICalendarItemEventStore items,
        ITaskTemplateEventStore templates,
        IGroupEventStore groups,
        ILogger<GetIcalFeed> logger,
        TimeProvider time,
        CancellationToken cancellationToken)
    {
        var calendarEvents = await calendars.ReadAsync(query.CalendarId, cancellationToken);
        var calendar = Calendar.Rehydrate(calendarEvents);

        // Same outcome (no feed) whether the calendar doesn't exist, is deleted, or the token is
        // wrong/revoked -- an anonymous request can't distinguish which, by design.
        if (calendar is null)
        {
            return new Result<string>.NotFound();
        }

        // Hash match first: an unknown token never causes a group read.
        if (calendar.FindMatchingToken(ShareSecret.Hash(query.Token)) is not { } tokenId)
        {
            return new Result<string>.NotFound();
        }

        var token = calendar.Tokens[tokenId];

        // Backstop: a "mine" feed only lives while its creator can still view the calendar, even if
        // an explicit revocation never ran (e.g. a role that came from a group). Same answer as an
        // unknown token. Everything feeds are unchanged.
        if (token.Kind == IcalFeedKind.MineAndUnassigned
            && await CalendarAuthorization.CheckView(calendar, token.IssuedBy, groups, cancellationToken) != CalendarAccess.Allowed)
        {
            logger.IcalFeedDeniedCreatorLostAccess(tokenId.Value, query.CalendarId.Value);

            return new Result<string>.NotFound();
        }

        var today = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        var from = today.AddDays(-LookBehind.Days);
        var to = today.AddDays(LookAhead.Days);

        var occurrences = await CalendarOccurrenceExpansion.ExpandAsync(query.CalendarId, calendar.TimeZoneId, calendar.Icon, from, to, items, templates, includeSkipped: false, cancellationToken);

        occurrences = IcalFeedFilter.Apply(token, occurrences);

        return new Result<string>.Success(IcalFeedWriter.Write(calendar.Name, occurrences, time));
    }
}
