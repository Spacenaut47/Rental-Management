using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class LeaseStore : ILeaseStore
{
    private readonly AppDbContext _db;

    public LeaseStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<Lease?> GetWithDetailsAsync(int id, CancellationToken cancellationToken = default)
        => _db.Leases
            .Include(l => l.Unit).ThenInclude(u => u!.Property)
            .Include(l => l.LeaseTenants).ThenInclude(lt => lt.Tenant)
            .FirstOrDefaultAsync(l => l.Id == id, cancellationToken);

    public Task<Lease?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _db.Leases
            .Include(l => l.LeaseTenants).ThenInclude(lt => lt.Tenant)
            .FirstOrDefaultAsync(l => l.Id == id, cancellationToken);

    public Task<bool> ExistsAsync(int id, CancellationToken cancellationToken = default)
        => _db.Leases.AnyAsync(l => l.Id == id, cancellationToken);

    public Task<bool> HasOverlapAsync(
        int unitId,
        DateTime startDateUtc,
        DateTime endDateUtc,
        int? excludeLeaseId,
        CancellationToken cancellationToken = default)
        => _db.Leases.AnyAsync(
            l => l.UnitId == unitId &&
                 l.IsActive &&
                 (excludeLeaseId == null || l.Id != excludeLeaseId) &&
                 l.StartDateUtc < endDateUtc &&
                 startDateUtc < l.EndDateUtc,
            cancellationToken);

    public Task<bool> HasPaymentsAsync(int leaseId, CancellationToken cancellationToken = default)
        => _db.Payments.AnyAsync(p => p.LeaseId == leaseId, cancellationToken);

    public Task<bool> HasAgreementsAsync(int leaseId, CancellationToken cancellationToken = default)
        => _db.LeaseAgreements.AnyAsync(a => a.LeaseId == leaseId, cancellationToken);

    public Task<bool> HasActiveLeaseForTenantUnitAsync(
        int tenantId,
        int unitId,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default)
        => _db.Leases.AnyAsync(
            l => l.LeaseTenants.Any(lt => lt.TenantId == tenantId) &&
                 l.UnitId == unitId &&
                 l.IsActive &&
                 l.StartDateUtc <= asOfUtc &&
                 l.EndDateUtc > asOfUtc,
            cancellationToken);

    public void Add(Lease lease) => _db.Leases.Add(lease);

    public void Remove(Lease lease) => _db.Leases.Remove(lease);
}
