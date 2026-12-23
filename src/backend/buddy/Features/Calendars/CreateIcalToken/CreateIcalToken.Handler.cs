using buddy.Common.Security;
using buddy.Common.Validation;
using buddy.Common;
using buddy.Features.Groups;

using FluentValidation;

namespace buddy.Features.Calendars;

public static class CreateIcalTokenHandler
{
    public static async Task<Result<IssuedIcalToken>> Handle(CreateIcalToken command, IValidator<CreateIcalToken> validator, ICalendarEventStore calendars, IGroupEventStore groups, ILogger<CreateIcalToken> logger, TimeProvider time, CancellationToken cancellationToken)
    {
        if (await validator.ValidateCommandAsync(command, cancellationToken) is { } problem)
        {
            return new Result<IssuedIcalToken>.Validation(problem);
        }

        var userId = command.UserId;
        var kind = command.Kind!.Value;

        var events = await calendars.ReadAsync(command.CalendarId, cancellationToken);
        var calendar = Calendar.Rehydrate(events);

        if (calendar is null)
        {
            return new Result<IssuedIcalToken>.NotFound();
        }

        var access = await CalendarAuthorization.CheckIcalToken(calendar, userId, kind, groups, cancellationToken);

        if (access != CalendarAccess.Allowed)
        {
            return access.ToDeniedResult<IssuedIcalToken>();
        }

        var (token, hash) = ShareSecret.Generate();
        var tokenId = IcalTokenId.New();

        await calendars.AppendAsync(
            command.CalendarId,
            [new IcalTokenIssued(command.CalendarId, tokenId, hash, userId, kind, time.GetUtcNow())],
            cancellationToken);

        logger.IcalTokenIssued(tokenId.Value, kind, command.CalendarId.Value, userId.Value);

        return new Result<IssuedIcalToken>.Success(new IssuedIcalToken(tokenId, token));
    }
}
