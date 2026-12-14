using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class UnitStore : IUnitStore
{
    private readonly AppDbContext _db;

    public UnitStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<Unit?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _db.Units.FirstOrDefaultAsync(u => u.Id == id, cancellationToken);

    public Task<Unit?> GetWithPropertyAsync(int id, CancellationToken cancellationToken = default)
        => _db.Units
            .Include(u => u.Property)
            .FirstOrDefaultAsync(u => u.Id == id, cancellationToken);

    public Task<bool> ExistsAsync(int id, CancellationToken cancellationToken = default)
        => _db.Units.AnyAsync(u => u.Id == id, cancellationToken);

    public Task<bool> ExistsUnitNumberAsync(
        int propertyId,
        string unitNumber,
        int? excludeUnitId = null,
        CancellationToken cancellationToken = default)
        => _db.Units.AnyAsync(
            u => u.PropertyId == propertyId &&
                 u.UnitNumber == unitNumber &&
                 (excludeUnitId == null || u.Id != excludeUnitId),
            cancellationToken);

    public Task<bool> IsOccupiedAsync(
        int unitId,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default)
        => _db.Leases.AnyAsync(
            l => l.UnitId == unitId &&
                 l.IsActive &&
                 l.StartDateUtc <= asOfUtc &&
                 l.EndDateUtc > asOfUtc,
            cancellationToken);

    public Task<bool> HasLeasesAsync(int unitId, CancellationToken cancellationToken = default)
        => _db.Leases.AnyAsync(l => l.UnitId == unitId, cancellationToken);

    public Task<bool> HasMaintenanceRequestsAsync(
        int unitId,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.AnyAsync(m => m.UnitId == unitId, cancellationToken);

    public void Add(Unit unit) => _db.Units.Add(unit);

    public void Remove(Unit unit) => _db.Units.Remove(unit);
}
