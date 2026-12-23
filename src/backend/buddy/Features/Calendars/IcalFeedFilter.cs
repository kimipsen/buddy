using System.Diagnostics;

namespace buddy.Features.Calendars;

public static class IcalFeedFilter
{
    // Everything returns the input list instance untouched, so those feeds stay byte-identical.
    // MineAndUnassigned keeps occurrences with no assignee or assigned to the token's creator.
    public static IReadOnlyCollection<CalendarItemOccurrence> Apply(IcalTokenInfo token, IReadOnlyCollection<CalendarItemOccurrence> occurrences) =>
        token.Kind switch
        {
            IcalFeedKind.Everything => occurrences,
            IcalFeedKind.MineAndUnassigned =>
                [.. occurrences.Where(o => o.AssignedTo is null || o.AssignedTo == token.IssuedBy.Value)],
            _ => throw new UnreachableException($"Unrecognized IcalFeedKind value: {token.Kind}."),
        };
}
