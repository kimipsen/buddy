using FluentValidation;

namespace buddy.Features.Calendars;

public sealed class CreateIcalTokenValidator : AbstractValidator<CreateIcalToken>
{
    public CreateIcalTokenValidator()
    {
        // Required: defaulting a missing kind to Everything (enum zero) would fail open for
        // non-owners' requests. JsonStringEnumConverter also accepts integers, so an undefined
        // one would bind.
        RuleFor(x => x.Kind)
            .NotNull()
            .IsInEnum();
    }
}
