using RentalManagement.Application.Dtos.Auth;

namespace RentalManagement.Application.Contracts;

public interface IAuthService
{
    Task<AuthResponse?> LoginAsync(
        string usernameOrEmail,
        string password,
        CancellationToken cancellationToken = default);

    Task<AuthUserDto?> GetCurrentUserAsync(int userId, CancellationToken cancellationToken = default);
}
