using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface IMaintenanceStore
{
    Task<MaintenanceRequest?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<bool> HasForPropertyAsync(int propertyId, CancellationToken cancellationToken = default);
    Task<bool> HasForUnitAsync(int unitId, CancellationToken cancellationToken = default);
    Task<bool> HasForTenantAsync(int tenantId, CancellationToken cancellationToken = default);
    void Add(MaintenanceRequest request);
    void Remove(MaintenanceRequest request);
}

public interface IMaintenanceQueries
{
    Task<PagedResult<MaintenanceReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? propertyId,
        int? unitId,
        int? tenantId,
        CancellationToken cancellationToken = default);

    Task<MaintenanceReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
}
