using RentalManagement.Application.Dtos.Auth;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Dtos.TenantPortal;

namespace RentalManagement.Application.Contracts;

public interface ITenantPortalService
{
    Task<TenantPortalProfileDto> GetProfileAsync(
        int userId,
        CancellationToken cancellationToken = default);

    Task<TenantPortalProfileDto> UpdateProfileAsync(
        int userId,
        TenantPortalProfileUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TenantPortalLeaseDto>> GetLeasesAsync(
        int userId,
        CancellationToken cancellationToken = default);

    Task<PagedResult<TenantPortalPaymentDto>> GetPaymentsAsync(
        int userId,
        PagedQuery paging,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TenantPortalRentSummaryDto>> GetRentSummaryAsync(
        int userId,
        CancellationToken cancellationToken = default);

    Task<PagedResult<TenantPortalMaintenanceDto>> GetMaintenanceAsync(
        int userId,
        PagedQuery paging,
        CancellationToken cancellationToken = default);

    Task<TenantPortalMaintenanceDto> CreateMaintenanceAsync(
        int userId,
        TenantMaintenanceCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<MaintenanceAttachmentDto>> GetMaintenanceAttachmentsAsync(
        int userId,
        int maintenanceRequestId,
        CancellationToken cancellationToken = default);

    Task<MaintenanceAttachmentDto?> UploadMaintenanceAttachmentAsync(
        int userId,
        int maintenanceRequestId,
        MaintenanceAttachmentUploadDto dto,
        string actor,
        CancellationToken cancellationToken = default);

    Task<MaintenanceAttachmentContentDto?> GetMaintenanceAttachmentContentAsync(
        int userId,
        int maintenanceRequestId,
        int attachmentId,
        CancellationToken cancellationToken = default);

    Task<bool> DeleteMaintenanceAttachmentAsync(
        int userId,
        int maintenanceRequestId,
        int attachmentId,
        string actor,
        CancellationToken cancellationToken = default);
}
