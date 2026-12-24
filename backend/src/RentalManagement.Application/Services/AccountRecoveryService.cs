using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Logging;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Services;

/// <summary>
/// Password recovery for all account roles. Requests always complete with the
/// same response so callers cannot probe whether an account exists.
/// </summary>
public sealed class AccountRecoveryService : IAccountRecoveryService
{
    private readonly IUserStore _users;
    private readonly IPasswordResetTokenStore _tokens;
    private readonly IRefreshTokenStore _refreshTokens;
    private readonly IPasswordHasher _hasher;
    private readonly IAuditLogWriter _audit;
    private readonly IEmailSender _email;
    private readonly ILogger<AccountRecoveryService> _logger;
    private readonly IUnitOfWork _uow;
    private readonly TimeProvider _timeProvider;
    private readonly AccountRecoveryOptions _options;
    private readonly PortalOptions _portalOptions;
    private readonly ISecurityStampCache? _securityStampCache;

    public AccountRecoveryService(
        IUserStore users,
        IPasswordResetTokenStore tokens,
        IRefreshTokenStore refreshTokens,
        IPasswordHasher hasher,
        IAuditLogWriter audit,
        IEmailSender email,
        ILogger<AccountRecoveryService> logger,
        IUnitOfWork uow,
        TimeProvider timeProvider,
        AccountRecoveryOptions options,
        PortalOptions portalOptions,
        ISecurityStampCache? securityStampCache = null)
    {
        _users = users ?? throw new ArgumentNullException(nameof(users));
        _tokens = tokens ?? throw new ArgumentNullException(nameof(tokens));
        _refreshTokens = refreshTokens ?? throw new ArgumentNullException(nameof(refreshTokens));
        _hasher = hasher ?? throw new ArgumentNullException(nameof(hasher));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _email = email ?? throw new ArgumentNullException(nameof(email));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
        _options = options ?? throw new ArgumentNullException(nameof(options));
        _portalOptions = portalOptions ?? throw new ArgumentNullException(nameof(portalOptions));
        _securityStampCache = securityStampCache;
    }

    public Task RequestResetAsync(
        string emailOrUsername,
        CancellationToken cancellationToken = default)
    {
        var identifier = emailOrUsername.Trim().ToUpperInvariant();

        return RequestResetCoreAsync(identifier, cancellationToken);
    }

    private async Task RequestResetCoreAsync(string normalizedIdentifier, CancellationToken cancellationToken)
    {
        var account = await _users.FindByNormalizedIdentifierAsync(
            normalizedIdentifier,
            cancellationToken);

        if (account is null)
        {
            // Do not reveal whether the identifier matches an account.
            _logger.LogInformation("Password recovery requested for an unknown identifier.");
            return;
        }

        var lifetime = _options.LifetimeMinutes > 0
            ? TimeSpan.FromMinutes(_options.LifetimeMinutes)
            : TimeSpan.FromMinutes(60);

        var (token, expiresAtUtc) = await _uow.ExecuteInTransactionAsync(async ct =>
        {
            var now = _timeProvider.GetUtcNow().UtcDateTime;

            foreach (var previous in await _tokens.GetActiveForUserAsync(account.Id, ct))
                previous.RevokedAtUtc = now;

            var tokenValue = CreateToken();
            var reset = new PasswordResetToken
            {
                UserId = account.Id,
                TokenHash = HashToken(tokenValue),
                CreatedAtUtc = now,
                ExpiresAtUtc = now.Add(lifetime)
            };
            _tokens.Add(reset);
            await _uow.SaveChangesAsync(ct);
            _securityStampCache?.Invalidate(reset.UserId);

            await _audit.AddAsync(
                "system",
                "Requested",
                nameof(PasswordResetToken),
                reset.Id,
                "Password recovery requested.",
                ct);
            await _uow.SaveChangesAsync(ct);
            _securityStampCache?.Invalidate(reset.UserId);

            return (tokenValue, reset.ExpiresAtUtc);
        }, cancellationToken);

        await TrySendResetEmailAsync(account, token, expiresAtUtc, cancellationToken);
    }

    public Task ResetPasswordAsync(
        string token,
        string newPassword,
        CancellationToken cancellationToken = default)
    {
        var hash = HashToken(token.Trim());

        return _uow.ExecuteInTransactionAsync(async ct =>
        {
            var now = _timeProvider.GetUtcNow().UtcDateTime;

            var reset = await _tokens.GetByTokenHashAsync(hash, ct);
            if (reset?.User is null ||
                reset.UsedAtUtc is not null ||
                reset.RevokedAtUtc is not null ||
                reset.ExpiresAtUtc <= now)
            {
                throw new ArgumentException("Password reset link is invalid or has expired.");
            }

            reset.User.PasswordHash = _hasher.HashPassword(newPassword);
            reset.User.LegacyPasswordHash = [];
            reset.User.LegacyPasswordSalt = [];
            reset.User.UpdatedAt = now;
            // Rotate the security stamp so access tokens issued before the reset
            // are rejected by the JWT bearer handler.
            reset.User.SecurityStamp = Guid.NewGuid().ToString("N");

            reset.UsedAtUtc = now;

            foreach (var other in await _tokens.GetOtherActiveForUserAsync(
                         reset.UserId,
                         reset.Id,
                         ct))
            {
                other.RevokedAtUtc = now;
            }

            foreach (var refreshToken in await _refreshTokens.GetActiveForUserAsync(reset.UserId, ct))
            {
                refreshToken.RevokedAtUtc = now;
                refreshToken.RevokedReason = "PasswordReset";
            }

            await _uow.SaveChangesAsync(ct);
            _securityStampCache?.Invalidate(reset.UserId);

            await _audit.AddAsync(
                reset.User.Username,
                "Completed",
                nameof(PasswordResetToken),
                reset.Id,
                "Password reset completed.",
                ct);
            await _uow.SaveChangesAsync(ct);
            _securityStampCache?.Invalidate(reset.UserId);
        }, cancellationToken);
    }

    private async Task TrySendResetEmailAsync(
        User user,
        string token,
        DateTime expiresAtUtc,
        CancellationToken cancellationToken)
    {
        var baseUrl = _portalOptions.BaseUrl.TrimEnd('/');
        var resetUrl = $"{baseUrl}/reset-password?token={Uri.EscapeDataString(token)}";

        var body =
            $"Hello {user.Username},{Environment.NewLine}{Environment.NewLine}" +
            "A password reset was requested for your rental portal account. " +
            $"Use this single-use link before {expiresAtUtc:u}:{Environment.NewLine}{resetUrl}" +
            $"{Environment.NewLine}{Environment.NewLine}" +
            "If you did not request this, you can ignore this message. Your password will not change.";

        try
        {
            await _email.SendAsync(
                user.Email,
                "Reset your rental portal password",
                body,
                cancellationToken);
        }
        catch (Exception ex)
        {
            // Never surface delivery failures to anonymous callers; operators can
            // resend once the mail configuration is corrected.
            _logger.LogError(
                ex,
                "Password recovery email could not be sent for user {UserId}.",
                user.Id);
        }
    }

    private static string CreateToken()
        => Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .Replace("+", "-")
            .Replace("/", "_")
            .TrimEnd('=');

    private static string HashToken(string token)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
