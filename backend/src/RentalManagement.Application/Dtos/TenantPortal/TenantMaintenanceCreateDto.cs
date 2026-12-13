namespace RentalManagement.Application.Dtos.TenantPortal;

public class TenantMaintenanceCreateDto
{
    public required int UnitId { get; set; }
    public required string Title { get; set; }
    public string? Description { get; set; }
}
