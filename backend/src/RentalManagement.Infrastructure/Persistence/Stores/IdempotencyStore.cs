using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class IdempotencyStore : IIdempotencyStore
{
    private readonly AppDbContext _db;

    public IdempotencyStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<IdempotencyRecord?> FindAsync(
        string key,
        string actor,
        string endpoint,
        CancellationToken cancellationToken = default)
        => _db.IdempotencyRecords.FirstOrDefaultAsync(
            r => r.Key == key && r.Actor == actor && r.Endpoint == endpoint,
            cancellationToken);

    public void Add(IdempotencyRecord record) => _db.IdempotencyRecords.Add(record);
}
