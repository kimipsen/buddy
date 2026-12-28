using buddy.Features.Users;

namespace buddy.Features.Calendars;

// IssuedBy is null in snapshots written before this change (UserId is a class) and nothing reads it
// from a snapshot; every handler rehydrates from events.
public sealed record IcalTokenInfo(string Hash, DateTimeOffset IssuedAt, UserId IssuedBy, IcalFeedKind Kind);
