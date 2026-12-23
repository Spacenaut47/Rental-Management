using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class TenantStore : ITenantStore
{
    private readonly AppDbContext _db;

    public TenantStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<Tenant?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _db.Tenants.FirstOrDefaultAsync(t => t.Id == id, cancellationToken);

    public Task<Tenant?> FindByUserIdAsync(
        int userId,
        CancellationToken cancellationToken = default)
        => _db.Tenants.FirstOrDefaultAsync(t => t.UserId == userId, cancellationToken);

    public Task<bool> ExistsAsync(int id, CancellationToken cancellationToken = default)
        => _db.Tenants.AnyAsync(t => t.Id == id, cancellationToken);

    public Task<bool> ExistsByNormalizedEmailAsync(
        string normalizedEmail,
        CancellationToken cancellationToken = default)
        => _db.Tenants.AnyAsync(t => t.NormalizedEmail == normalizedEmail, cancellationToken);

    public Task<bool> HasLeasesAsync(int tenantId, CancellationToken cancellationToken = default)
        => _db.LeaseTenants.AnyAsync(lt => lt.TenantId == tenantId, cancellationToken);

    public Task<bool> HasMaintenanceRequestsAsync(
        int tenantId,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.AnyAsync(m => m.TenantId == tenantId, cancellationToken);

    public void Add(Tenant tenant) => _db.Tenants.Add(tenant);

    public void Remove(Tenant tenant) => _db.Tenants.Remove(tenant);
}
