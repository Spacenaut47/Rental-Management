using System.Security.Cryptography;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Auth;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Services;

public sealed class AuthService : IAuthService
{
    private readonly IUserStore _users;
    private readonly IRefreshTokenStore _refreshTokens;
    private readonly IPasswordHasher _hasher;
    private readonly ITokenService _tokenService;
    private readonly IAuditLogWriter _audit;
    private readonly IUnitOfWork _uow;
    private readonly TimeProvider _timeProvider;

    public AuthService(
        IUserStore users,
        IRefreshTokenStore refreshTokens,
        IPasswordHasher hasher,
        ITokenService tokenService,
        IAuditLogWriter audit,
        IUnitOfWork uow,
        TimeProvider timeProvider)
    {
        _users = users ?? throw new ArgumentNullException(nameof(users));
        _refreshTokens = refreshTokens ?? throw new ArgumentNullException(nameof(refreshTokens));
        _hasher = hasher ?? throw new ArgumentNullException(nameof(hasher));
        _tokenService = tokenService ?? throw new ArgumentNullException(nameof(tokenService));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public async Task<AuthSessionResult?> LoginAsync(
        string usernameOrEmail,
        string password,
        CancellationToken cancellationToken = default)
    {
        var normalizedIdentifier = usernameOrEmail.Trim().ToUpperInvariant();
        var user = await _users.FindByNormalizedIdentifierAsync(normalizedIdentifier, cancellationToken);
        if (user is null)
            return null;

        var needsLegacyUpgrade = user.LegacyPasswordHash.Length > 0 || user.LegacyPasswordSalt.Length > 0;
        if (needsLegacyUpgrade)
        {
            if (!_hasher.VerifyLegacyPassword(
                    password,
                    user.LegacyPasswordHash,
                    user.LegacyPasswordSalt))
            {
                return null;
            }
        }
        else if (!_hasher.VerifyPassword(password, user.PasswordHash))
        {
            return null;
        }

        return await _uow.ExecuteInTransactionAsync(async ct =>
        {
            if (needsLegacyUpgrade)
            {
                var upgradedHash = _hasher.HashPassword(password);
                CryptographicOperations.ZeroMemory(user.LegacyPasswordHash);
                CryptographicOperations.ZeroMemory(user.LegacyPasswordSalt);
                user.PasswordHash = upgradedHash;
                user.LegacyPasswordHash = [];
                user.LegacyPasswordSalt = [];
            }

            return await IssueSessionCoreAsync(user, ct);
        }, cancellationToken);
    }

    public async Task<AuthSessionResult?> RefreshAsync(
        string refreshToken,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(refreshToken))
            return null;

        var tokenHash = _tokenService.HashRefreshToken(refreshToken.Trim());

        return await _uow.ExecuteInTransactionAsync<AuthSessionResult?>(async ct =>
        {
            var now = _timeProvider.GetUtcNow().UtcDateTime;
            var existing = await _refreshTokens.GetByTokenHashAsync(tokenHash, ct);
            if (existing?.User is null)
                return null;

            // Reuse detection: presenting an already-rotated token compromises the
            // rotation chain, so revoke every active token in the family.
            if (existing.UsedAtUtc is not null)
            {
                await RevokeFamilyAsync(existing.FamilyId, now, "ReuseDetected", ct);
                await _audit.AddAsync(
                    existing.User.Username,
                    "ReuseDetected",
                    nameof(RefreshToken),
                    existing.Id,
                    $"Refresh token reuse detected for family {existing.FamilyId}.",
                    ct);
                await _uow.SaveChangesAsync(ct);
                return null;
            }

            if (existing.RevokedAtUtc is not null)
                return null;

            if (existing.ExpiresAtUtc <= now)
            {
                existing.RevokedAtUtc = now;
                existing.RevokedReason = "Expired";
                await _uow.SaveChangesAsync(ct);
                return null;
            }

            var (newRawToken, newTokenHash, refreshExpiresAtUtc) = _tokenService.CreateRefreshToken();
            existing.UsedAtUtc = now;
            existing.RevokedAtUtc = now;
            existing.ReplacedByTokenHash = newTokenHash;
            existing.RevokedReason = "Rotated";

            _refreshTokens.Add(new RefreshToken
            {
                UserId = existing.UserId,
                FamilyId = existing.FamilyId,
                TokenHash = newTokenHash,
                CreatedAtUtc = now,
                ExpiresAtUtc = refreshExpiresAtUtc
            });

            await _uow.SaveChangesAsync(ct);

            return new AuthSessionResult
            {
                Response = CreateResponse(existing.User),
                RefreshToken = newRawToken,
                RefreshTokenExpiresAtUtc = refreshExpiresAtUtc
            };
        }, cancellationToken);
    }

    public async Task LogoutAsync(
        string refreshToken,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(refreshToken))
            return;

        var tokenHash = _tokenService.HashRefreshToken(refreshToken.Trim());

        await _uow.ExecuteInTransactionAsync(async ct =>
        {
            var existing = await _refreshTokens.GetByTokenHashAsync(tokenHash, ct);
            if (existing is null)
                return;

            var now = _timeProvider.GetUtcNow().UtcDateTime;
            await RevokeFamilyAsync(existing.FamilyId, now, "Logout", ct);
            await _uow.SaveChangesAsync(ct);
        }, cancellationToken);
    }

    public Task<AuthSessionResult> IssueSessionAsync(
        User user,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(user);
        return _uow.ExecuteInTransactionAsync(ct => IssueSessionCoreAsync(user, ct), cancellationToken);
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

    private async Task<AuthSessionResult> IssueSessionCoreAsync(User user, CancellationToken ct)
    {
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var (rawToken, tokenHash, refreshExpiresAtUtc) = _tokenService.CreateRefreshToken();

        _refreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            FamilyId = Guid.NewGuid().ToString("N"),
            TokenHash = tokenHash,
            CreatedAtUtc = now,
            ExpiresAtUtc = refreshExpiresAtUtc
        });

        await _uow.SaveChangesAsync(ct);

        return new AuthSessionResult
        {
            Response = CreateResponse(user),
            RefreshToken = rawToken,
            RefreshTokenExpiresAtUtc = refreshExpiresAtUtc
        };
    }

    private async Task RevokeFamilyAsync(
        string familyId,
        DateTime now,
        string reason,
        CancellationToken ct)
    {
        foreach (var token in await _refreshTokens.GetActiveByFamilyAsync(familyId, ct))
        {
            token.RevokedAtUtc = now;
            token.RevokedReason = reason;
        }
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
