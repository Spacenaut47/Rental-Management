namespace RentalManagement.Application.Dtos.TenantPortal;

public class TenantPortalProfileDto
{
    public int TenantId { get; set; }
    public required string FirstName { get; set; }
    public required string LastName { get; set; }
    public required string Email { get; set; }
    public string? Phone { get; set; }
    public required string AccountEmail { get; set; }
    public required string Username { get; set; }
}
