using RentalManagement.Domain.Enums;

namespace RentalManagement.Domain.Entities;

public class User
{
    public int Id { get; set; }
    public required string Username { get; set; }
    public required string Email { get; set; }
    public string NormalizedUsername { get; set; } = string.Empty;
    public string NormalizedEmail { get; set; } = string.Empty;
    public required string PasswordHash { get; set; }
    public string SecurityStamp { get; set; } = Guid.NewGuid().ToString("N");
    public required byte[] LegacyPasswordHash { get; set; }
    public required byte[] LegacyPasswordSalt { get; set; }
    public RoleType Role { get; set; } = RoleType.Tenant;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}
