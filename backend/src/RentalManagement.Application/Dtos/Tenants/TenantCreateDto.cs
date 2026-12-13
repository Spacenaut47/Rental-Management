namespace RentalManagement.Application.Dtos.Tenants;

public class TenantCreateDto
{
    public required string FirstName { get; set; }
    public required string LastName { get; set; }
    public required string Email { get; set; }
    public string? Phone { get; set; }
}
