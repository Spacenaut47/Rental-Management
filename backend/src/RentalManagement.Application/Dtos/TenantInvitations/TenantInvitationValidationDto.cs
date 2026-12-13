namespace RentalManagement.Application.Dtos.TenantInvitations;

public class TenantInvitationValidationDto
{
    public required string FirstName { get; set; }
    public required string LastName { get; set; }
    public required string Email { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
}
