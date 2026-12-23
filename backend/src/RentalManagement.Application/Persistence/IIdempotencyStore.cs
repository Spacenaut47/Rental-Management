using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface IIdempotencyStore
{
    Task<IdempotencyRecord?> FindAsync(
        string key,
        string actor,
        string endpoint,
        CancellationToken cancellationToken = default);

    void Add(IdempotencyRecord record);
}
