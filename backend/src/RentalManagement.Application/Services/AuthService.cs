using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Auth;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using System.Security.Cryptography;

namespace RentalManagement.Application.Services;

public sealed class AuthService : IAuthService
{
    private readonly IUserStore _users;
    private readonly IPasswordHasher _hasher;
    private readonly ITokenService _tokenService;
    private readonly IUnitOfWork _uow;

    public AuthService(
        IUserStore users,
        IPasswordHasher hasher,
        ITokenService tokenService,
        IUnitOfWork uow)
    {
        _users = users ?? throw new ArgumentNullException(nameof(users));
        _hasher = hasher ?? throw new ArgumentNullException(nameof(hasher));
        _tokenService = tokenService ?? throw new ArgumentNullException(nameof(tokenService));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
    }

    public async Task<AuthResponse?> LoginAsync(
        string usernameOrEmail,
        string password,
        CancellationToken cancellationToken = default)
    {
        var normalizedIdentifier = usernameOrEmail.Trim().ToUpperInvariant();
        var user = await _users.FindByNormalizedIdentifierAsync(normalizedIdentifier, cancellationToken);
        if (user is null)
            return null;

        if (user.LegacyPasswordHash.Length > 0 || user.LegacyPasswordSalt.Length > 0)
        {
            if (!_hasher.VerifyLegacyPassword(
                    password,
                    user.LegacyPasswordHash,
                    user.LegacyPasswordSalt))
            {
                return null;
            }

            var upgradedHash = _hasher.HashPassword(password);
            CryptographicOperations.ZeroMemory(user.LegacyPasswordHash);
            CryptographicOperations.ZeroMemory(user.LegacyPasswordSalt);
            user.PasswordHash = upgradedHash;
            user.LegacyPasswordHash = [];
            user.LegacyPasswordSalt = [];
            await _uow.SaveChangesAsync(cancellationToken);
        }
        else if (!_hasher.VerifyPassword(password, user.PasswordHash))
        {
            return null;
        }

        return CreateResponse(user);
    }

    public async Task<AuthUserDto?> GetCurrentUserAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var user = await _users.GetByIdAsync(userId, cancellationToken);
        return user is null
            ? null
            : new AuthUserDto
            {
                Id = user.Id,
                Username = user.Username,
                Email = user.Email,
                Role = user.Role,
                CreatedAt = user.CreatedAt
            };
    }

    private AuthResponse CreateResponse(User user)
    {
        var (token, expires) = _tokenService.CreateAccessToken(user);
        return new AuthResponse
        {
            AccessToken = token,
            ExpiresAtUtc = expires,
            UserId = user.Id,
            Username = user.Username,
            Email = user.Email,
            Role = user.Role
        };
    }
}
