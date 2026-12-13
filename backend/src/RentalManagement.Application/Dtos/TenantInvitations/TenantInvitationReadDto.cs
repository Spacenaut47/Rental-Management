namespace RentalManagement.Application.Dtos.TenantInvitations;

public class TenantInvitationReadDto
{
    public int Id { get; set; }
    public int TenantId { get; set; }
    public required string Email { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? AcceptedAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public required string Status { get; set; }
}
