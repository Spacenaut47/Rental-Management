using System.Security.Cryptography;
using System.Text;
using backend.Domain.Entities;
using backend.Repositories.Interfaces;
using backend.Services.Auth;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

/// <summary>
/// Password recovery for all account roles. Requests always complete with the
/// same response so callers cannot probe whether an account exists.
/// </summary>
public class AccountRecoveryService : IAccountRecoveryService
{
    private static readonly TimeSpan DefaultLifetime = TimeSpan.FromMinutes(60);

    private readonly IUnitOfWork _uow;
    private readonly IPasswordHasher _hasher;
    private readonly IAuditLogService _audit;
    private readonly IEmailSender _email;
    private readonly ILogger<AccountRecoveryService> _logger;
    private readonly IConfiguration _configuration;
    private readonly TimeSpan _lifetime;

    public AccountRecoveryService(
        IUnitOfWork uow,
        IPasswordHasher hasher,
        IAuditLogService audit,
        IEmailSender email,
        ILogger<AccountRecoveryService> logger,
        IConfiguration configuration)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _hasher = hasher ?? throw new ArgumentNullException(nameof(hasher));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _email = email ?? throw new ArgumentNullException(nameof(email));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        _configuration = configuration ?? throw new ArgumentNullException(nameof(configuration));

        var configuredMinutes = configuration.GetValue("AccountRecovery:LifetimeMinutes", 60);
        _lifetime = configuredMinutes > 0
            ? TimeSpan.FromMinutes(configuredMinutes)
            : DefaultLifetime;
    }

    public async Task RequestResetAsync(string emailOrUsername)
    {
        var identifier = emailOrUsername.Trim().ToUpperInvariant();
        var user = await _uow.Users
            .FindAsync(u =>
                u.NormalizedEmail == identifier || u.NormalizedUsername == identifier);

        var account = user.FirstOrDefault();
        if (account is null)
        {
            // Do not reveal whether the identifier matches an account.
            _logger.LogInformation("Password recovery requested for an unknown identifier.");
            return;
        }

        await using var transaction = await _uow.BeginTransactionAsync();

        var now = DateTime.UtcNow;
        var tokenRepo = _uow.GetRepository<PasswordResetToken>();
        var active = await tokenRepo.Query()
            .Where(t => t.UserId == account.Id && t.UsedAtUtc == null && t.RevokedAtUtc == null)
            .ToListAsync();

        foreach (var previous in active)
        {
            previous.RevokedAtUtc = now;
            tokenRepo.Update(previous);
        }

        var token = CreateToken();
        var reset = new PasswordResetToken
        {
            UserId = account.Id,
            TokenHash = HashToken(token),
            CreatedAtUtc = now,
            ExpiresAtUtc = now.Add(_lifetime)
        };
        await tokenRepo.AddAsync(reset);
        await _uow.SaveChangesAsync();

        await _audit.WriteAsync(
            "system",
            "Requested",
            nameof(PasswordResetToken),
            reset.Id,
            "Password recovery requested.");

        if (transaction is not null)
            await transaction.CommitAsync();

        await TrySendResetEmailAsync(account, token, reset.ExpiresAtUtc);
    }

    public async Task ResetPasswordAsync(string token, string newPassword)
    {
        var hash = HashToken(token.Trim());
        var now = DateTime.UtcNow;

        await using var transaction = await _uow.BeginTransactionAsync();

        var tokenRepo = _uow.GetRepository<PasswordResetToken>();
        var reset = await tokenRepo.Query()
            .Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == hash);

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
        _uow.Users.Update(reset.User);

        reset.UsedAtUtc = now;
        tokenRepo.Update(reset);

        var otherActive = await tokenRepo.Query()
            .Where(t =>
                t.UserId == reset.UserId &&
                t.Id != reset.Id &&
                t.UsedAtUtc == null &&
                t.RevokedAtUtc == null)
            .ToListAsync();

        foreach (var other in otherActive)
        {
            other.RevokedAtUtc = now;
            tokenRepo.Update(other);
        }

        await _uow.SaveChangesAsync();

        await _audit.WriteAsync(
            reset.User.Username,
            "Completed",
            nameof(PasswordResetToken),
            reset.Id,
            "Password reset completed.");

        if (transaction is not null)
            await transaction.CommitAsync();
    }

    private async Task TrySendResetEmailAsync(User user, string token, DateTime expiresAtUtc)
    {
        var baseUrl = _configuration["Email:PortalBaseUrl"]?.TrimEnd('/')
            ?? "http://localhost:5173";
        var resetUrl = $"{baseUrl}/reset-password?token={Uri.EscapeDataString(token)}";

        var body =
            $"Hello {user.Username},{Environment.NewLine}{Environment.NewLine}" +
            "A password reset was requested for your rental portal account. " +
            $"Use this single-use link before {expiresAtUtc:u}:{Environment.NewLine}{resetUrl}" +
            $"{Environment.NewLine}{Environment.NewLine}" +
            "If you did not request this, you can ignore this message. Your password will not change.";

        try
        {
            await _email.SendAsync(user.Email, "Reset your rental portal password", body);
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
