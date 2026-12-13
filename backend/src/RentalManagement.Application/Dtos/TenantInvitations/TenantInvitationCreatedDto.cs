namespace RentalManagement.Application.Dtos.TenantInvitations;

public class TenantInvitationCreatedDto
{
    public int Id { get; set; }
    public int TenantId { get; set; }
    public required string Email { get; set; }
    public required string Token { get; set; }
    public required string AcceptUrl { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
}
