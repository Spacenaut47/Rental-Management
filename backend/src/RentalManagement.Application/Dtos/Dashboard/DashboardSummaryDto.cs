namespace RentalManagement.Application.Dtos.Dashboard;

public sealed class DashboardLeaseActionDto
{
    public int Id { get; init; }
    public int UnitId { get; init; }
    public int TenantId { get; init; }
    public DateTime StartDateUtc { get; init; }
    public DateTime EndDateUtc { get; init; }
    public decimal MonthlyRent { get; init; }
    public bool IsActive { get; init; }
    public bool StoredIsActive { get; init; }
}

public sealed class DashboardMaintenanceActionDto
{
    public int Id { get; init; }
    public string Title { get; init; } = string.Empty;
    public int Priority { get; init; }
    public int Status { get; init; }
    public DateTime CreatedAtUtc { get; init; }
}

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
    public IReadOnlyList<DashboardLeaseActionDto> ActionLeases { get; init; } = [];
    public IReadOnlyList<DashboardMaintenanceActionDto> ActionMaintenance { get; init; } = [];
}
