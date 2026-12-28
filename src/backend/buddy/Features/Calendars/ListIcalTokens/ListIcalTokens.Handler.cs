using buddy.Common;
using buddy.Features.Groups;

namespace buddy.Features.Calendars;

public static class ListIcalTokensHandler
{
    public static async Task<Result<IReadOnlyCollection<IcalTokenSummary>>> Handle(ListIcalTokens query, ICalendarEventStore calendars, IGroupEventStore groups, CancellationToken cancellationToken)
    {
        var userId = query.UserId;

        var events = await calendars.ReadAsync(query.CalendarId, cancellationToken);
        var calendar = Calendar.Rehydrate(events);

        if (calendar is null)
        {
            return new Result<IReadOnlyCollection<IcalTokenSummary>>.NotFound();
        }

        var access = await CalendarAuthorization.CheckView(calendar, userId, groups, cancellationToken);

        if (access != CalendarAccess.Allowed)
        {
            return access.ToDeniedResult<IReadOnlyCollection<IcalTokenSummary>>();
        }

        // Only the caller's own tokens: a token is a bearer secret tied to its issuer.
        var tokens = calendar.Tokens
            .Where(kv => kv.Value.IssuedBy == userId)
            .Select(kv => new IcalTokenSummary(kv.Key.Value, kv.Value.IssuedAt, kv.Value.Kind))
            .ToArray();

        return new Result<IReadOnlyCollection<IcalTokenSummary>>.Success(tokens);
    }
}
