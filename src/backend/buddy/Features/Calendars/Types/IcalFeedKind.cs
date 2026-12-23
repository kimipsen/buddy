namespace buddy.Features.Calendars;

// Which occurrences an iCal feed token exposes.
//
// Everything is the zero value on purpose: IcalTokenIssued events written before this enum existed
// have no Kind and deserialize to default(IcalFeedKind), which must keep behaving as before (the
// whole calendar). That is the fail-safe direction for old events. Never rely on the default for
// new tokens: the create endpoint requires an explicit kind, otherwise an absent value would
// silently grant the widest feed. Same trap as CalendarRole in CalendarAuthorization.ResolveRole,
// opposite direction.
public enum IcalFeedKind
{
    Everything = 0,
    MineAndUnassigned = 1
}
