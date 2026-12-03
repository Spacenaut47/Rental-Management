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
    Task<IReadOnlyList<TenantPortalPaymentDto>> GetPaymentsAsync(int userId);
    Task<IReadOnlyList<TenantPortalRentSummaryDto>> GetRentSummaryAsync(int userId);
    Task<IReadOnlyList<TenantPortalMaintenanceDto>> GetMaintenanceAsync(int userId);
    Task<TenantPortalMaintenanceDto> CreateMaintenanceAsync(
        int userId,
        TenantMaintenanceCreateDto dto,
        string actor);
}
