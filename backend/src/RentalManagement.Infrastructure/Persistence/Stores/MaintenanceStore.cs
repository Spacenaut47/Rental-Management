using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class MaintenanceStore : IMaintenanceStore
{
    private readonly AppDbContext _db;

    public MaintenanceStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<MaintenanceRequest?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.FirstOrDefaultAsync(m => m.Id == id, cancellationToken);

    public Task<bool> HasForPropertyAsync(
        int propertyId,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.AnyAsync(m => m.PropertyId == propertyId, cancellationToken);

    public Task<bool> HasForUnitAsync(int unitId, CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.AnyAsync(m => m.UnitId == unitId, cancellationToken);

    public Task<bool> HasForTenantAsync(int tenantId, CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.AnyAsync(m => m.TenantId == tenantId, cancellationToken);

    public void Add(MaintenanceRequest request) => _db.MaintenanceRequests.Add(request);

    public void Remove(MaintenanceRequest request) => _db.MaintenanceRequests.Remove(request);
}
