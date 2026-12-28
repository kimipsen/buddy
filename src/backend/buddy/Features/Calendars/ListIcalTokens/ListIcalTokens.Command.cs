using System.Security.Claims;

using buddy.Features.Users;

namespace buddy.Features.Calendars;

public sealed record ListIcalTokens(UserId UserId, CalendarId CalendarId)
{
    public static ListIcalTokens FromClaims(ClaimsPrincipal principal, CalendarId calendarId) => new(principal.GetRequiredUserId(), calendarId);
}

// Never exposes the hash -- just enough for the caller to recognize which of their tokens to revoke.
public sealed record IcalTokenSummary(Guid TokenId, DateTimeOffset IssuedAt, IcalFeedKind Kind);
