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
    // Optional paging is a backward-compatible addition: omitting page/pageSize
    // returns the tenant's full history exactly as before.
    Task<IReadOnlyList<TenantPortalPaymentDto>> GetPaymentsAsync(int userId, int? page = null, int? pageSize = null);
    Task<IReadOnlyList<TenantPortalRentSummaryDto>> GetRentSummaryAsync(int userId);
    Task<IReadOnlyList<TenantPortalMaintenanceDto>> GetMaintenanceAsync(int userId, int? page = null, int? pageSize = null);
    Task<TenantPortalMaintenanceDto> CreateMaintenanceAsync(
        int userId,
        TenantMaintenanceCreateDto dto,
        string actor);
}
