namespace RentalManagement.Domain.Entities;

public class TenantInvitation
{
    public int Id { get; set; }
    public required int TenantId { get; set; }
    public required string Email { get; set; }
    public required string NormalizedEmail { get; set; }
    public required string TokenHash { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? AcceptedAtUtc { get; set; }
    public int? AcceptedUserId { get; set; }
    public DateTime? RevokedAtUtc { get; set; }

    public Tenant? Tenant { get; set; }
}
