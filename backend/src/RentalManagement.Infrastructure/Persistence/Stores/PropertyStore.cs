using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class PropertyStore : IPropertyStore
{
    private readonly AppDbContext _db;

    public PropertyStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<Property?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _db.Properties.FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

    public Task<bool> ExistsAsync(int id, CancellationToken cancellationToken = default)
        => _db.Properties.AnyAsync(p => p.Id == id, cancellationToken);

    public Task<bool> HasUnitsAsync(int propertyId, CancellationToken cancellationToken = default)
        => _db.Units.AnyAsync(u => u.PropertyId == propertyId, cancellationToken);

    public Task<bool> HasMaintenanceRequestsAsync(
        int propertyId,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.AnyAsync(m => m.PropertyId == propertyId, cancellationToken);

    public void Add(Property property) => _db.Properties.Add(property);

    public void Remove(Property property) => _db.Properties.Remove(property);
}
