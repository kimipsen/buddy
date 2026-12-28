using System.Security.Claims;

using buddy.Features.Users;

namespace buddy.Features.Calendars;

public sealed record CreateIcalToken(UserId UserId, CalendarId CalendarId, IcalFeedKind? Kind)
{
    public static CreateIcalToken FromClaims(ClaimsPrincipal principal, CalendarId calendarId, IcalFeedKind? kind) =>
        new(principal.GetRequiredUserId(), calendarId, kind);
}

// Token is the plaintext subscription secret -- returned exactly once, on creation, and never again.
public sealed record IssuedIcalToken(IcalTokenId TokenId, string Token);
