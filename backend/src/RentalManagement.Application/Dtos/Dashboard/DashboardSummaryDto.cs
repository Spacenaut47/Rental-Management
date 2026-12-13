namespace RentalManagement.Application.Dtos.Dashboard;

public sealed class DashboardSummaryDto
{
    public int Properties { get; init; }
    public int Tenants { get; init; }
    public int Units { get; init; }
    public int OccupiedUnits { get; init; }
    public int ActiveLeases { get; init; }
    public int OpenMaintenance { get; init; }
    public decimal TotalPayments { get; init; }
    public decimal MonthlyRent { get; init; }
}
