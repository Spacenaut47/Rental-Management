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

    Task<IReadOnlyList<MaintenanceAttachmentDto>> GetAttachmentsAsync(
        int maintenanceRequestId,
        CancellationToken cancellationToken = default);
    Task<MaintenanceAttachment?> GetAttachmentContentAsync(
        int maintenanceRequestId,
        int attachmentId,
        CancellationToken cancellationToken = default);
    Task<MaintenanceAttachment?> GetAttachmentAsync(
        int maintenanceRequestId,
        int attachmentId,
        CancellationToken cancellationToken = default);
    Task<int> CountAttachmentsAsync(
        int maintenanceRequestId,
        CancellationToken cancellationToken = default);
    void AddAttachment(MaintenanceAttachment attachment);
    void RemoveAttachment(MaintenanceAttachment attachment);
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
