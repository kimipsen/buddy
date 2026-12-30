using buddy.Common.Concurrency;
using buddy.Features.Users;

using Marten;

namespace buddy.Features.Mealplans;

public sealed class MartenAiSessionEventStore(IMealplansStore store) : IAiSessionEventStore
{
    public async Task<IReadOnlyCollection<MealplanAiSessionEvent>> ReadAsync(MealplanAiSessionId id, CancellationToken cancellationToken)
    {
        await using var session = store.QuerySession();
        var events = await session.Events.FetchStreamAsync(id.Value, token: cancellationToken);
        session.ObserveStream(id.Value, events);

        return [.. events.Select(e => MealplanAiSessionEvent.FromPayload(e.Data))];
    }

    public async Task<MealplanAiSession?> FindSnapshotAsync(MealplanAiSessionId id, CancellationToken cancellationToken)
    {
        await using var session = store.QuerySession();
        var snapshot = await session.LoadAsync<MealplanAiSessionSnapshot>(id.Value, cancellationToken);

        return snapshot?.MealplanAiSession;
    }

    public async Task<IReadOnlyCollection<MealplanAiSessionEvent>> CreateAsync(MealplanAiSessionId id, IReadOnlyCollection<MealplanAiSessionEvent> events, CancellationToken cancellationToken)
    {
        var started = events.FirstOrDefault() switch
        {
            AiSessionStarted e => e,
            _ => throw new InvalidOperationException("The first event of a new AI session stream must be AiSessionStarted."),
        };

        var payloads = events
            .Select(e => e.Value ?? throw new InvalidOperationException("Cannot persist an empty AI session event."))
            .ToArray();

        await using var session = store.LightweightSession();
        session.StartTrackedStream(id.Value, payloads);
        session.Store(new AiSessionIndexDocument(id.Value, started.ChildId.Value, started.OccurredAt, events.Max(e => e.OccurredAt)));

        await session.SaveChangesAsync(cancellationToken);

        return events;
    }

    public async Task AppendAsync(MealplanAiSessionId id, IReadOnlyCollection<MealplanAiSessionEvent> events, CancellationToken cancellationToken)
    {
        if (events.Count == 0)
        {
            return;
        }

        var payloads = events
            .Select(e => e.Value ?? throw new InvalidOperationException("Cannot persist an empty AI session event."))
            .ToArray();

        await using var session = store.LightweightSession();
        session.AppendTracked(id.Value, payloads);

        if (await session.LoadAsync<AiSessionIndexDocument>(id.Value, cancellationToken) is { } index)
        {
            session.Store(index with { LastActivityAt = events.Max(e => e.OccurredAt) });
        }

        await session.SaveChangesAsync(cancellationToken);
    }

    public async Task<(MealplanAiSessionId Id, DateTimeOffset StartedAt)?> FindLatestForChildAsync(UserId childId, CancellationToken cancellationToken)
    {
        await using var session = store.QuerySession();

        // Stryker disable all : Marten translates this expression tree; a mutant switch in the lambda makes it unqueryable (#366)
        var doc = await session.Query<AiSessionIndexDocument>()
            .Where(d => d.ChildId == childId.Value)
            .OrderByDescending(d => d.StartedAt)
            .FirstOrDefaultAsync(cancellationToken);
        // Stryker restore all

        return doc is null ? null : (new MealplanAiSessionId(doc.Id), doc.StartedAt);
    }

    public async Task<IReadOnlyCollection<AiSessionIndexDocument>> ListRetentionCandidatesAsync(DateTimeOffset inactiveSince, CancellationToken cancellationToken)
    {
        await using var session = store.QuerySession();

        // Stryker disable all : Marten translates this expression tree; a mutant switch in the lambda makes it unqueryable (#366)
        return await session.Query<AiSessionIndexDocument>()
            .Where(d => d.ContentErasedAt == null)
            .Where(d => (d.LastActivityAt != null && d.LastActivityAt <= inactiveSince) || (d.LastActivityAt == null && d.StartedAt <= inactiveSince))
            .ToListAsync(cancellationToken);
        // Stryker restore all
    }

    public async Task UpdateIndexAsync(AiSessionIndexDocument index, CancellationToken cancellationToken)
    {
        await using var session = store.LightweightSession();
        session.Store(index);

        await session.SaveChangesAsync(cancellationToken);
    }
}
