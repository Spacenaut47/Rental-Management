using RentalManagement.Application.Dtos.Auth;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Contracts;

public interface IAuthService
{
    Task<AuthSessionResult?> LoginAsync(
        string usernameOrEmail,
        string password,
        CancellationToken cancellationToken = default);

    Task<AuthSessionResult?> RefreshAsync(
        string refreshToken,
        CancellationToken cancellationToken = default);

    Task LogoutAsync(
        string refreshToken,
        CancellationToken cancellationToken = default);

    Task<AuthSessionResult> IssueSessionAsync(
        User user,
        CancellationToken cancellationToken = default);

    Task<AuthUserDto?> GetCurrentUserAsync(int userId, CancellationToken cancellationToken = default);
}
