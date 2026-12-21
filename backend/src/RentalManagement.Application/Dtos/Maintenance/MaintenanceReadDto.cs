using RentalManagement.Application.Common;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.Maintenance;

public class MaintenanceReadDto
{
    public int Id { get; set; }
    public string Code => EntityCodes.Maintenance(Id);
    public int PropertyId { get; set; }
    public int? UnitId { get; set; }
    public int? TenantId { get; set; }
    public string? PropertyName { get; set; }
    public string? UnitNumber { get; set; }
    public string? TenantName { get; set; }
    public string? TenantEmail { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public MaintenancePriority Priority { get; set; }
    public MaintenanceStatus Status { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}
