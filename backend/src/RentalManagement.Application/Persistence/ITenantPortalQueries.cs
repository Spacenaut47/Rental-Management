using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.TenantPortal;

namespace RentalManagement.Application.Persistence;

public interface ITenantPortalQueries
{
    Task<IReadOnlyList<TenantPortalLeaseDto>> GetLeasesAsync(
        int tenantId,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default);

    Task<PagedResult<TenantPortalPaymentDto>> GetPaymentsAsync(
        int tenantId,
        PagedQuery paging,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<TenantPortalRentSummaryDto>> GetRentSummaryAsync(
        int tenantId,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default);

    Task<PagedResult<TenantPortalMaintenanceDto>> GetMaintenanceAsync(
        int tenantId,
        PagedQuery paging,
        CancellationToken cancellationToken = default);
}
