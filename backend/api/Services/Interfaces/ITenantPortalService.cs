using backend.Dtos.Common;
using backend.Dtos.TenantPortal;

namespace backend.Services.Interfaces;

public interface ITenantPortalService
{
    Task<TenantPortalProfileDto> GetProfileAsync(int userId);
    Task<TenantPortalProfileDto> UpdateProfileAsync(
        int userId,
        TenantPortalProfileUpdateDto dto,
        string actor);
    Task<IReadOnlyList<TenantPortalLeaseDto>> GetLeasesAsync(int userId);
    Task<PagedResult<TenantPortalPaymentDto>> GetPaymentsAsync(int userId, PagedQuery paging);
    Task<IReadOnlyList<TenantPortalRentSummaryDto>> GetRentSummaryAsync(int userId);
    Task<PagedResult<TenantPortalMaintenanceDto>> GetMaintenanceAsync(int userId, PagedQuery paging);
    Task<TenantPortalMaintenanceDto> CreateMaintenanceAsync(
        int userId,
        TenantMaintenanceCreateDto dto,
        string actor);
}
