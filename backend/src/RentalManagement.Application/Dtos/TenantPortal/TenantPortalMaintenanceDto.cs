using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.TenantPortal;

public class TenantPortalMaintenanceDto
{
    public int Id { get; set; }
    public int PropertyId { get; set; }
    public required string PropertyName { get; set; }
    public int? UnitId { get; set; }
    public string? UnitNumber { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
    public MaintenancePriority Priority { get; set; }
    public MaintenanceStatus Status { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}
