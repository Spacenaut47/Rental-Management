namespace RentalManagement.Application.Dtos.Dashboard;

public sealed class DashboardAnalyticsDto
{
    public int Days { get; init; }
    public decimal Collected { get; init; }
    public decimal PreviousCollected { get; init; }
    public double ChangePercent { get; init; }
    public double OccupancyRate { get; init; }
    public int LeasesExpiringSoon { get; init; }
    public IReadOnlyList<RevenuePointDto> RevenueTrend { get; init; } = Array.Empty<RevenuePointDto>();
    public IReadOnlyList<StatusCountDto> MaintenanceByStatus { get; init; } = Array.Empty<StatusCountDto>();
}
