using RentalManagement.Application.Contracts;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Services;

public sealed class LeaseAgreementExpiryProcessor : ILeaseAgreementExpiryProcessor
{
    private readonly ILeaseAgreementStore _store;
    private readonly IAuditLogWriter _audit;
    private readonly IUnitOfWork _uow;
    private readonly TimeProvider _timeProvider;

    public LeaseAgreementExpiryProcessor(
        ILeaseAgreementStore store,
        IAuditLogWriter audit,
        IUnitOfWork uow,
        TimeProvider timeProvider)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public Task<int> ProcessAsync(CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var now = _timeProvider.GetUtcNow().UtcDateTime;

            // Fetch only IDs — never materialize agreements (and their PDF blobs)
            // just to flip a status.
            var expiredIds = await _store.GetExpiredPendingIdsAsync(now, ct);
            if (expiredIds.Count == 0) return 0;

            // The status predicate in the update guarantees each agreement is
            // transitioned exactly once even if signing races this worker.
            var transitionedIds = await _store.MarkExpiredAsync(expiredIds, now, ct);
            if (transitionedIds.Count == 0) return 0;

            foreach (var id in transitionedIds)
            {
                await _audit.AddAsync(
                    "system",
                    "Expired",
                    nameof(LeaseAgreement),
                    id,
                    "Signing window expired",
                    ct);
            }

            await _uow.SaveChangesAsync(ct);
            return transitionedIds.Count;
        }, cancellationToken);
}
