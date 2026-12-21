using RentalManagement.Application.Common;

namespace RentalManagement.Application.Dtos.Tenants;

public class TenantReadDto
{
    public int Id { get; set; }
    public string Code => EntityCodes.Tenant(Id);
    public required string FirstName { get; set; }
    public required string LastName { get; set; }
    public required string Email { get; set; }
    public string? Phone { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}
