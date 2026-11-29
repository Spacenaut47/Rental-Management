using backend.Dtos.Dashboard;

namespace backend.Services.Interfaces;

public interface IDashboardService
{
    Task<DashboardSummaryDto> GetSummaryAsync(CancellationToken cancellationToken = default);
    Task<DashboardAnalyticsDto> GetAnalyticsAsync(int days, CancellationToken cancellationToken = default);
}
