using RentalManagement.Application.Dtos.Dashboard;

namespace RentalManagement.Application.Contracts;

public interface IDashboardService
{
    Task<DashboardSummaryDto> GetSummaryAsync(CancellationToken cancellationToken = default);
    Task<DashboardAnalyticsDto> GetAnalyticsAsync(int days, CancellationToken cancellationToken = default);
}
