using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class LeaseAgreementStore : ILeaseAgreementStore
{
    private readonly AppDbContext _db;

    public LeaseAgreementStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<LeaseAgreement?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.LeaseAgreements.FirstOrDefaultAsync(a => a.Id == id, cancellationToken);

    public Task<LeaseAgreement?> GetSnapshotAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.LeaseAgreements
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == id, cancellationToken);

    public async Task<int> GetNextVersionAsync(
        int leaseId,
        CancellationToken cancellationToken = default)
    {
        var lastVersion = await _db.LeaseAgreements
            .Where(a => a.LeaseId == leaseId)
            .Select(a => (int?)a.Version)
            .OrderByDescending(v => v)
            .FirstOrDefaultAsync(cancellationToken);

        return (lastVersion ?? 0) + 1;
    }

    public async Task<AgreementPdf?> GetPdfAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        var agreement = await _db.LeaseAgreements
            .AsNoTracking()
            .Where(a => a.Id == id)
            .Select(a => new { a.Id, a.TenantId, a.Version, a.Content, a.ContentSha256, a.Status })
            .FirstOrDefaultAsync(cancellationToken);

        return agreement is null
            ? null
            : new AgreementPdf(
                agreement.Content,
                $"lease-agreement-{agreement.Id}-v{agreement.Version}.pdf",
                agreement.TenantId,
                agreement.ContentSha256,
                agreement.Status is LeaseAgreementStatus.Signed or LeaseAgreementStatus.Void);
    }

    public async Task<IReadOnlyList<int>> GetExpiredPendingIdsAsync(
        DateTime asOfUtc,
        CancellationToken cancellationToken = default)
        => await _db.LeaseAgreements
            .AsNoTracking()
            .Where(a => a.Status == LeaseAgreementStatus.PendingSignature &&
                        a.ExpiresAtUtc != null &&
                        a.ExpiresAtUtc <= asOfUtc)
            .Select(a => a.Id)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<int>> MarkExpiredAsync(
        IReadOnlyCollection<int> ids,
        DateTime expiredAtUtc,
        CancellationToken cancellationToken = default)
    {
        if (ids.Count == 0) return [];

        var updated = await _db.LeaseAgreements
            .Where(a => ids.Contains(a.Id) &&
                        a.Status == LeaseAgreementStatus.PendingSignature)
            .ExecuteUpdateAsync(
                setters => setters
                    .SetProperty(a => a.Status, LeaseAgreementStatus.Expired)
                    .SetProperty(a => a.UpdatedAtUtc, expiredAtUtc),
                cancellationToken);

        if (updated == 0) return [];
        if (updated == ids.Count) return ids.ToList();

        // Some agreements changed state concurrently; report only the ones
        // this update actually transitioned.
        return await _db.LeaseAgreements
            .AsNoTracking()
            .Where(a => ids.Contains(a.Id) &&
                        a.Status == LeaseAgreementStatus.Expired &&
                        a.UpdatedAtUtc == expiredAtUtc)
            .Select(a => a.Id)
            .ToListAsync(cancellationToken);
    }

    public void Add(LeaseAgreement agreement) => _db.LeaseAgreements.Add(agreement);
}
