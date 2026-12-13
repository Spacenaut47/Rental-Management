namespace RentalManagement.Application.Dtos.TenantInvitations;

public class TenantInvitationAcceptDto
{
    public required string Token { get; set; }
    public required string Username { get; set; }
    public required string Password { get; set; }
}
