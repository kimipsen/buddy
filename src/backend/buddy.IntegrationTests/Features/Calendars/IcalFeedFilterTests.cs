using System.Collections.Immutable;

using buddy.Features.Calendars;
using buddy.Features.Users;

using Xunit;

namespace buddy.IntegrationTests.Features.Calendars;

public sealed class IcalFeedFilterTests
{
    private static readonly UserId Creator = new(Guid.CreateVersion7());
    private static readonly Guid Someone = Guid.CreateVersion7();

    private static IcalTokenInfo Token(IcalFeedKind kind) => new("hash", DateTimeOffset.UnixEpoch, Creator, kind);

    private static CalendarItemOccurrence Occurrence(Guid? assignedTo) => new(
        new CalendarItemId(Guid.CreateVersion7()),
        CalendarItemKind.Event,
        "Title",
        "star",
        null,
        "#00ff00",
        new OccurrenceTiming.Timed(DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch.AddHours(1)),
        false,
        false,
        false,
        false,
        Creator.Value,
        Creator.Value,
        assignedTo,
        null,
        ImmutableArray<int>.Empty);

    [Fact]
    public void Everything_returns_the_same_list_instance()
    {
        IReadOnlyList<CalendarItemOccurrence> input = [Occurrence(null), Occurrence(Someone), Occurrence(Creator.Value)];

        Assert.Same(input, IcalFeedFilter.Apply(Token(IcalFeedKind.Everything), input));
    }

    [Fact]
    public void MineAndUnassigned_keeps_unassigned_and_the_creators_items_and_drops_everyone_elses()
    {
        var unassigned = Occurrence(null);
        var mine = Occurrence(Creator.Value);
        var theirs = Occurrence(Someone);

        var result = IcalFeedFilter.Apply(Token(IcalFeedKind.MineAndUnassigned), [unassigned, theirs, mine]);

        Assert.Equal([unassigned, mine], result);
    }

    [Fact]
    public void MineAndUnassigned_of_an_empty_list_is_empty()
    {
        Assert.Empty(IcalFeedFilter.Apply(Token(IcalFeedKind.MineAndUnassigned), []));
    }

    [Fact]
    public void An_unknown_kind_throws_instead_of_exposing_everything()
    {
        Assert.ThrowsAny<Exception>(() => IcalFeedFilter.Apply(Token((IcalFeedKind)99), [Occurrence(Someone)]));
    }
}
