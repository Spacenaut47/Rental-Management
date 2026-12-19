using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.Maintenance;

public class MaintenanceUpdateDto
{
    public required string Title { get; set; }
    public string? Description { get; set; }
    public MaintenancePriority Priority { get; set; }
    public MaintenanceStatus Status { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
}
