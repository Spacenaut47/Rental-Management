namespace RentalManagement.Application.Dtos.Auth;

public sealed class AuthSessionResult
{
    public required AuthResponse Response { get; init; }
    public required string RefreshToken { get; init; }
    public DateTime RefreshTokenExpiresAtUtc { get; init; }
}
