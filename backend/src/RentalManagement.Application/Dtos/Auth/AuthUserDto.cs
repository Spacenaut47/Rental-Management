using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.Auth;

public sealed class AuthUserDto
{
    public int Id { get; init; }
    public required string Username { get; init; }
    public required string Email { get; init; }
    public RoleType Role { get; init; }
    public DateTime CreatedAt { get; init; }
}
