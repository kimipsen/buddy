using buddy.Common.Concurrency;
using buddy.Common.Erasure;

using JasperFx;

using Marten;

namespace buddy.Features.Users;

public sealed class MartenUserEventStore(IUsersStore store, TimeProvider time) : IUserEventStore
{
    public async Task<KeycloakIdentity?> FindIdentityAsync(KeycloakSubject keycloakSubject, CancellationToken cancellationToken)
    {
        await using var session = store.QuerySession();

        return await session.LoadAsync<KeycloakIdentity>(keycloakSubject.Value, cancellationToken);
    }

    public async Task DeleteAsync(UserId userId, KeycloakSubject keycloakSubject, IReadOnlyCollection<UserEvent> events, CancellationToken cancellationToken)
    {
        var payloads = events
            .Select(e => e.Value ?? throw new InvalidOperationException("Cannot persist an empty user event."))
            .ToArray();

        await using var session = store.LightweightSession();

        if (payloads.Length > 0)
        {
            session.AppendTracked(userId.Value, payloads);
        }

        session.Store(new KeycloakIdentity(keycloakSubject.Value, userId, Deleted: true));

        await session.SaveChangesAsync(cancellationToken);
    }

    public async Task EraseAsync(UserId userId, CancellationToken cancellationToken)
    {
        if (!await store.MaskStreamAsync<UserSnapshot>(userId.Value, cancellationToken))
        {
            // No stream, so no UserErased to append: the snapshot is deleted, which finishes the erasure.
            return;
        }

        await using var session = store.LightweightSession();
        session.AppendTracked(userId.Value, [new UserErased(userId, time.GetUtcNow())]);
        await session.SaveChangesAsync(cancellationToken);
    }

    public async Task RecordErasureAsync(UserId userId, CancellationToken cancellationToken)
    {
        await using var session = store.LightweightSession();
        session.Store(new ErasureLedgerEntry(userId.Value, time.GetUtcNow()));
        await session.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyCollection<UserId>> ListUnfinishedErasuresAsync(CancellationToken cancellationToken)
    {
        await using var session = store.QuerySession();

        // Stryker disable all : Marten translates this expression tree; a mutant switch in the lambda makes it unqueryable (#366)
        var deleted = await session.Query<UserSnapshot>()
            .Where(s => s.User.IsDeleted && !s.User.IsErased)
            .Select(s => s.Id)
            .ToListAsync(cancellationToken);

        var ledger = await session.Query<ErasureLedgerEntry>().Select(e => e.Id).ToListAsync(cancellationToken);
        var restored = ledger.Count == 0
            ? []
            : await session.Query<UserSnapshot>()
                .Where(s => ledger.Contains(s.Id) && !s.User.IsErased)
                .Select(s => s.Id)
                .ToListAsync(cancellationToken);
        // Stryker restore all

        return [.. deleted.Union(restored).Select(id => new UserId(id))];
    }

    public async Task<IReadOnlyCollection<UserEvent>> ReadAsync(UserId userId, CancellationToken cancellationToken)
    {
        await using var session = store.QuerySession();
        var events = await session.Events.FetchStreamAsync(userId.Value, token: cancellationToken);
        session.ObserveStream(userId.Value, events);

        return [.. events.Select(e => UserEvent.FromPayload(e.Data))];
    }

    public async Task<User?> FindSnapshotAsync(UserId userId, CancellationToken cancellationToken)
    {
        await using var session = store.QuerySession();
        var snapshot = await session.LoadAsync<UserSnapshot>(userId.Value, cancellationToken);

        return snapshot?.User;
    }

    public async Task<IReadOnlyCollection<UserEvent>> CreateAsync(KeycloakSubject keycloakSubject, UserId userId, IReadOnlyCollection<UserEvent> events, CancellationToken cancellationToken)
    {
        var payloads = events
            .Select(e => e.Value ?? throw new InvalidOperationException("Cannot persist an empty user event."))
            .ToArray();

        await using var session = store.LightweightSession();

        // Stored in the same transaction as the stream start: either both the identity
        // link and the events land, or neither does. Insert (not Store) rejects a
        // duplicate subject via the KeycloakIdentity primary key, which is what actually
        // guards against concurrent creation for the same subject -- across processes,
        // not just within one, unlike an in-memory gate.
        session.Insert(new KeycloakIdentity(keycloakSubject.Value, userId));
        session.StartTrackedStream(userId.Value, payloads);

        try
        {
            await session.SaveChangesAsync(cancellationToken);
        }
        catch (DocumentAlreadyExistsException)
        {
            // Lost the race: another request already created this subject. Return what it produced.
            var winningUserId = (await FindIdentityAsync(keycloakSubject, cancellationToken))?.UserId
                ?? throw new InvalidOperationException($"Expected an existing Keycloak identity for subject '{keycloakSubject.Value}' after a creation conflict.");

            return await ReadAsync(winningUserId, cancellationToken);
        }

        return events;
    }

    public async Task AppendAsync(UserId userId, IReadOnlyCollection<UserEvent> events, CancellationToken cancellationToken)
    {
        if (events.Count == 0)
        {
            return;
        }

        var payloads = events
            .Select(e => e.Value ?? throw new InvalidOperationException("Cannot persist an empty user event."))
            .ToArray();

        await using var session = store.LightweightSession();
        session.AppendTracked(userId.Value, payloads);

        await session.SaveChangesAsync(cancellationToken);
    }
}
