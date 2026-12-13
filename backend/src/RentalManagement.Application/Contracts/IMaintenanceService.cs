using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;

namespace RentalManagement.Application.Contracts;

public interface IMaintenanceService
{
    Task<PagedResult<MaintenanceReadDto>> GetAsync(
        PagedQuery query,
        int? propertyId = null,
        int? unitId = null,
        int? tenantId = null,
        CancellationToken cancellationToken = default);
    Task<MaintenanceReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<MaintenanceReadDto> CreateAsync(MaintenanceCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<MaintenanceReadDto?> UpdateAsync(int id, MaintenanceUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
}
