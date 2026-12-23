using System.Diagnostics;

using buddy.Common;
using buddy.Features.Groups;
using buddy.Features.Users;

namespace buddy.Features.Calendars;

public enum CalendarAccess
{
    Allowed,
    // The calendar doesn't exist, is deleted, or the caller isn't a member -- collapsed into one
    // outcome so a non-member can't distinguish a private calendar from a missing one.
    NotFound,
    // The caller can see the calendar but lacks the permission tier the operation requires.
    Forbidden
}

public static class CalendarAccessExtensions
{
    // Maps a denied CalendarAccess to the matching Result<T> failure. Callers must already know
    // access isn't Allowed -- see every CheckView/CheckContribute/CheckOwner call site.
    public static Result<T> ToDeniedResult<T>(this CalendarAccess access) => access switch
    {
        CalendarAccess.Forbidden => new Result<T>.Forbidden(),
        CalendarAccess.NotFound => new Result<T>.NotFound(),
        CalendarAccess.Allowed => throw new UnreachableException("ToDeniedResult called with CalendarAccess.Allowed."),
        _ => throw new UnreachableException($"Unrecognized CalendarAccess value: {access}."),
    };
}

// Resolves a user's effective CalendarRole on a calendar: an explicit Calendar.Members entry wins;
// otherwise the owning Group is loaded (mirroring how Calendar itself is rehydrated per request, no
// caching layer) and its CalendarPermissionPolicy maps the caller's group role -- see
// docs/backend/analysis/group-owned-calendars-and-permissions.md for the full resolution contract.
public static class CalendarAuthorization
{
    public static async Task<CalendarAccess> CheckView(Calendar calendar, UserId userId, IGroupEventStore groups, CancellationToken cancellationToken)
    {
        var role = await ResolveRole(calendar, userId, groups, cancellationToken);

        return role is not null ? CalendarAccess.Allowed : CalendarAccess.NotFound;
    }

    public static async Task<CalendarAccess> CheckContribute(Calendar calendar, UserId userId, IGroupEventStore groups, CancellationToken cancellationToken)
    {
        var role = await ResolveRole(calendar, userId, groups, cancellationToken);

        if (role is null)
        {
            return CalendarAccess.NotFound;
        }

        return role is CalendarRole.Owner or CalendarRole.Contributor ? CalendarAccess.Allowed : CalendarAccess.Forbidden;
    }

    public static async Task<CalendarAccess> CheckOwner(Calendar calendar, UserId userId, IGroupEventStore groups, CancellationToken cancellationToken)
    {
        var role = await ResolveRole(calendar, userId, groups, cancellationToken);

        if (role is null)
        {
            return CalendarAccess.NotFound;
        }

        return role == CalendarRole.Owner ? CalendarAccess.Allowed : CalendarAccess.Forbidden;
    }

    // Who may create an iCal token of a given kind: any member for MineAndUnassigned, owners only
    // for Everything (it exposes other people's items). No role at all -> NotFound.
    public static async Task<CalendarAccess> CheckIcalToken(Calendar calendar, UserId userId, IcalFeedKind kind, IGroupEventStore groups, CancellationToken cancellationToken)
    {
        var role = await ResolveRole(calendar, userId, groups, cancellationToken);

        if (role is null)
        {
            return CalendarAccess.NotFound;
        }

        return kind switch
        {
            IcalFeedKind.Everything => role == CalendarRole.Owner ? CalendarAccess.Allowed : CalendarAccess.Forbidden,
            IcalFeedKind.MineAndUnassigned => CalendarAccess.Allowed,
            _ => throw new UnreachableException($"Unrecognized IcalFeedKind value: {kind}."),
        };
    }

    private static async Task<CalendarRole?> ResolveRole(Calendar calendar, UserId userId, IGroupEventStore groups, CancellationToken cancellationToken)
    {
        if (calendar.IsDeleted)
        {
            return null;
        }

        // Explicit per-calendar grants always win, unconditionally -- even over a higher-privilege
        // group-derived role.
        if (calendar.Members.TryGetValue(userId, out var explicitRole))
        {
            return explicitRole;
        }

        var group = Group.Rehydrate(await groups.ReadAsync(calendar.GroupId, cancellationToken));

        // TryGetValue, never GetValueOrDefault: CalendarRole's default value is Owner (enum
        // case 0), so defaulting a missing policy entry would fail *open*. A missing entry
        // must fail closed -- treated the same as not being a group member at all.
        if (group is not null && !group.IsDeleted
            && group.Members.TryGetValue(userId, out var groupRole)
            && group.CalendarPermissionPolicy.TryGetValue(groupRole, out var mappedRole))
        {
            return mappedRole;
        }

        return null;
    }
}
