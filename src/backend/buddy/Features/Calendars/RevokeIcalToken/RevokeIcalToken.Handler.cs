using buddy.Common;
using buddy.Features.Groups;

namespace buddy.Features.Calendars;

public static class RevokeIcalTokenHandler
{
    public static async Task<Result<Unit>> Handle(RevokeIcalToken command, ICalendarEventStore calendars, IGroupEventStore groups, ILogger<RevokeIcalToken> logger, TimeProvider time, CancellationToken cancellationToken)
    {
        var userId = command.UserId;

        var events = await calendars.ReadAsync(command.CalendarId, cancellationToken);
        var calendar = Calendar.Rehydrate(events);

        if (calendar is null)
        {
            return new Result<Unit>.NotFound();
        }

        var access = await CalendarAuthorization.CheckView(calendar, userId, groups, cancellationToken);

        if (access != CalendarAccess.Allowed)
        {
            return access.ToDeniedResult<Unit>();
        }

        // One lookup on id AND issuer: an unknown id and someone else's token take the same
        // branch, so the 404 bodies are identical and ids can't be probed.
        if (!calendar.Tokens.TryGetValue(command.TokenId, out var token) || token.IssuedBy != userId)
        {
            return new Result<Unit>.NotFound();
        }

        await calendars.AppendAsync(
            command.CalendarId,
            [new IcalTokenRevoked(command.CalendarId, command.TokenId, userId, time.GetUtcNow())],
            cancellationToken);

        logger.IcalTokenRevoked(command.TokenId.Value, command.CalendarId.Value, userId.Value);

        return new Result<Unit>.Success(Unit.Value);
    }
}
