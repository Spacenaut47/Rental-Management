using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Units;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface IUnitStore
{
    Task<Unit?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<Unit?> GetWithPropertyAsync(int id, CancellationToken cancellationToken = default);
    Task<bool> ExistsAsync(int id, CancellationToken cancellationToken = default);
    Task<bool> ExistsUnitNumberAsync(
        int propertyId,
        string unitNumber,
        int? excludeUnitId = null,
        CancellationToken cancellationToken = default);
    Task<bool> IsOccupiedAsync(
        int unitId,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default);
    Task<bool> HasLeasesAsync(int unitId, CancellationToken cancellationToken = default);
    Task<bool> HasMaintenanceRequestsAsync(int unitId, CancellationToken cancellationToken = default);
    void Add(Unit unit);
    void Remove(Unit unit);
}

public interface IUnitQueries
{
    Task<PagedResult<UnitReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? propertyId,
        CancellationToken cancellationToken = default);

    Task<UnitReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
}
