using System.Security.Claims;

using buddy.Common;

using Microsoft.AspNetCore.Http.HttpResults;

using Wolverine;

namespace buddy.Features.Calendars;

public static class CreateIcalTokenEndpoint
{
    public static RouteGroupBuilder MapCreateIcalToken(this RouteGroupBuilder calendars)
    {
        calendars.MapPost("/{calendarId:guid}/ical-tokens", async Task<Results<Ok<IcalTokenResponse>, NotFound, ForbidHttpResult, BadRequest<ErrorEnvelope>>> (
            ClaimsPrincipal principal,
            Guid calendarId,
            CreateIcalTokenRequest? request,
            IMessageBus bus,
            HttpContext httpContext,
            CancellationToken cancellationToken) =>
        {
            var command = CreateIcalToken.FromClaims(principal, new CalendarId(calendarId), request?.Kind);
            var result = await bus.InvokeAsync<Result<IssuedIcalToken>>(command, cancellationToken);

            return result switch
            {
                Result<IssuedIcalToken>.Success(var issued) => TypedResults.Ok(new IcalTokenResponse(
                    issued.TokenId.Value,
                    issued.Token,
                    $"/calendars/{calendarId}/ical/{issued.Token}")),
                Result<IssuedIcalToken>.Forbidden => TypedResults.Forbid(),
                Result<IssuedIcalToken>.NotFound => TypedResults.NotFound(),
                Result<IssuedIcalToken>.Validation(var problem) => TypedResults.BadRequest(problem.ToEnvelope(httpContext)),
            };
        })
        .WithName("CreateCalendarIcalToken");

        return calendars;
    }
}

// Kind is nullable with a null default on purpose: RespectRequiredConstructorParameters would
// otherwise reject a body of {} before the validator runs, and an absent body binds to null. Either
// way the validator answers 400 -- a missing kind never silently means Everything.
public sealed record CreateIcalTokenRequest(IcalFeedKind? Kind = null);

// Token is the plaintext subscription secret -- returned exactly once, here, and never again.
// The caller is responsible for storing it; SubscriptionPath is the ready-to-paste feed URL path
// (relative -- prefix with this API's host).
public sealed record IcalTokenResponse(Guid TokenId, string Token, string SubscriptionPath);
