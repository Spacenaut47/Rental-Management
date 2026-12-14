using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Logging;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Auth;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.TenantInvitations;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Services;

public sealed class TenantInvitationService : ITenantInvitationService
{
    private const string PendingInvitationMessage =
        "An invitation is already pending for this email address. " +
        "Resend the existing invitation instead of creating a new one.";

    private readonly ITenantInvitationStore _invitations;
    private readonly ITenantInvitationQueries _queries;
    private readonly ITenantStore _tenants;
    private readonly IUserStore _users;
    private readonly IPasswordHasher _hasher;
    private readonly ITokenService _tokenService;
    private readonly IAuditLogWriter _audit;
    private readonly IEmailSender _email;
    private readonly ILogger<TenantInvitationService> _logger;
    private readonly IUnitOfWork _uow;
    private readonly TimeProvider _timeProvider;
    private readonly TenantInvitationOptions _options;
    private readonly PortalOptions _portalOptions;

    public TenantInvitationService(
        ITenantInvitationStore invitations,
        ITenantInvitationQueries queries,
        ITenantStore tenants,
        IUserStore users,
        IPasswordHasher hasher,
        ITokenService tokenService,
        IAuditLogWriter audit,
        IEmailSender email,
        ILogger<TenantInvitationService> logger,
        IUnitOfWork uow,
        TimeProvider timeProvider,
        TenantInvitationOptions options,
        PortalOptions portalOptions)
    {
        _invitations = invitations ?? throw new ArgumentNullException(nameof(invitations));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _tenants = tenants ?? throw new ArgumentNullException(nameof(tenants));
        _users = users ?? throw new ArgumentNullException(nameof(users));
        _hasher = hasher ?? throw new ArgumentNullException(nameof(hasher));
        _tokenService = tokenService ?? throw new ArgumentNullException(nameof(tokenService));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _email = email ?? throw new ArgumentNullException(nameof(email));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
        _options = options ?? throw new ArgumentNullException(nameof(options));
        _portalOptions = portalOptions ?? throw new ArgumentNullException(nameof(portalOptions));
    }

    public Task<PagedResult<TenantInvitationReadDto>> GetAllAsync(
        PagedQuery paging,
        int? tenantId = null,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(paging, tenantId, cancellationToken);

    public async Task<TenantInvitationCreatedDto> CreateAsync(
        int tenantId,
        string actor,
        CancellationToken cancellationToken = default)
    {
        var (invitation, token) = await _uow.ExecuteInTransactionAsync(async ct =>
        {
            var tenant = await _tenants.GetByIdAsync(tenantId, ct)
                ?? throw new KeyNotFoundException($"Tenant {tenantId} does not exist.");

            await EnsureTenantCanBeInvitedAsync(tenant, ct);

            // Reject duplicates instead of silently revoking the pending link:
            // resending is the explicit way to reissue. The check runs inside the
            // transaction begun above and is keyed by the normalized email across
            // all tenant records rather than TenantId.
            var normalizedEmail = NormalizeEmail(tenant.Email);
            if (await _invitations.ExistsPendingAsync(normalizedEmail, Now, ct))
                throw new InvalidOperationException(PendingInvitationMessage);

            var (created, token) = BuildInvitation(tenant, actor);
            if (!await _invitations.TryAddAsync(created, ct))
                throw new InvalidOperationException(PendingInvitationMessage);

            await _audit.AddAsync(
                actor,
                "Created",
                nameof(TenantInvitation),
                created.Id,
                created.Email,
                ct);
            await _uow.SaveChangesAsync(ct);

            return (created, token);
        }, cancellationToken);

        await TrySendInvitationEmailAsync(invitation, token, cancellationToken);

        return CreatedDto(invitation, token);
    }

    public async Task<TenantInvitationCreatedDto?> ResendAsync(
        int invitationId,
        string actor,
        CancellationToken cancellationToken = default)
    {
        var result = await _uow.ExecuteInTransactionAsync<(TenantInvitation? Invitation, string Token)>(async ct =>
        {
            var existing = await _invitations.GetByIdAsync(invitationId, ct);
            if (existing is null) return (null, string.Empty);

            if (existing.AcceptedAtUtc is not null)
                throw new InvalidOperationException("Accepted invitations cannot be resent.");

            var tenant = await _tenants.GetByIdAsync(existing.TenantId, ct)
                ?? throw new KeyNotFoundException("The invited tenant no longer exists.");

            await EnsureTenantCanBeInvitedAsync(tenant, ct);

            // The invitation being resent may have been issued to an earlier
            // email address, so it is revoked explicitly in addition to any
            // active invitations for the tenant's current email.
            if (existing.RevokedAtUtc is null)
                existing.RevokedAtUtc = Now;
            await RevokeActiveInvitationsAsync(NormalizeEmail(tenant.Email), ct);

            var (created, token) = BuildInvitation(tenant, actor);
            if (!await _invitations.TryAddAsync(created, ct))
                throw new InvalidOperationException(PendingInvitationMessage);

            await _audit.AddAsync(
                actor,
                "Resent",
                nameof(TenantInvitation),
                created.Id,
                created.Email,
                ct);
            await _uow.SaveChangesAsync(ct);

            return (created, token);
        }, cancellationToken);

        if (result.Invitation is null) return null;

        await TrySendInvitationEmailAsync(result.Invitation, result.Token, cancellationToken);
        return CreatedDto(result.Invitation, result.Token);
    }

    public Task<bool> RevokeAsync(
        int invitationId,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var existing = await _invitations.GetByIdAsync(invitationId, ct);
            if (existing is null) return false;

            if (existing.AcceptedAtUtc is not null)
                throw new InvalidOperationException("Accepted invitations cannot be revoked.");

            if (existing.RevokedAtUtc is null)
            {
                existing.RevokedAtUtc = Now;
                await _uow.SaveChangesAsync(ct);

                await _audit.AddAsync(
                    actor,
                    "Revoked",
                    nameof(TenantInvitation),
                    existing.Id,
                    existing.Email,
                    ct);
                await _uow.SaveChangesAsync(ct);
            }

            return true;
        }, cancellationToken);

    public async Task<TenantInvitationValidationDto?> ValidateAsync(
        string token,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(token)) return null;

        var invitation = await _invitations.GetByTokenHashAsync(HashToken(token.Trim()), cancellationToken);
        if (invitation?.Tenant is null || !IsRedeemable(invitation)) return null;
        if (invitation.Tenant.UserId.HasValue) return null;

        if (await _users.ExistsByNormalizedEmailAsync(invitation.NormalizedEmail, cancellationToken))
            return null;

        return new TenantInvitationValidationDto
        {
            FirstName = invitation.Tenant.FirstName,
            LastName = invitation.Tenant.LastName,
            Email = invitation.Email,
            ExpiresAtUtc = invitation.ExpiresAtUtc
        };
    }

    public Task<AuthResponse> AcceptAsync(
        TenantInvitationAcceptDto dto,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var invitation = await _invitations.GetByTokenHashAsync(
                HashToken(dto.Token.Trim()),
                ct);

            if (invitation?.Tenant is null || !IsRedeemable(invitation))
                throw new ArgumentException("Invitation is invalid or has expired.");

            var tenant = invitation.Tenant;
            if (tenant.UserId.HasValue)
                throw new InvalidOperationException("This tenant already has a linked account.");

            var email = invitation.Email.Trim();
            var normalizedEmail = email.ToUpperInvariant();
            var username = dto.Username.Trim();
            var normalizedUsername = username.ToUpperInvariant();

            if (await _users.ExistsByNormalizedUsernameAsync(normalizedUsername, ct))
                throw new InvalidOperationException("Username already exists.");
            if (await _users.ExistsByNormalizedEmailAsync(normalizedEmail, ct))
                throw new InvalidOperationException("An account with the tenant email already exists.");

            var user = new User
            {
                Username = username,
                Email = email,
                NormalizedUsername = normalizedUsername,
                NormalizedEmail = normalizedEmail,
                PasswordHash = _hasher.HashPassword(dto.Password),
                LegacyPasswordHash = [],
                LegacyPasswordSalt = [],
                Role = RoleType.Tenant
            };

            _users.Add(user);
            await _uow.SaveChangesAsync(ct);

            tenant.UserId = user.Id;
            invitation.AcceptedAtUtc = Now;
            invitation.AcceptedUserId = user.Id;
            await _uow.SaveChangesAsync(ct);

            await _audit.AddAsync(
                "invitation",
                "Accepted",
                nameof(TenantInvitation),
                invitation.Id,
                email,
                ct);
            await _uow.SaveChangesAsync(ct);

            var (accessToken, expiresAtUtc) = _tokenService.CreateAccessToken(user);

            return new AuthResponse
            {
                AccessToken = accessToken,
                ExpiresAtUtc = expiresAtUtc,
                UserId = user.Id,
                Username = user.Username,
                Email = user.Email,
                Role = user.Role
            };
        }, cancellationToken);

    private DateTime Now => _timeProvider.GetUtcNow().UtcDateTime;

    private async Task EnsureTenantCanBeInvitedAsync(Tenant tenant, CancellationToken cancellationToken)
    {
        if (tenant.UserId.HasValue)
            throw new InvalidOperationException("Tenant already has a linked account.");

        if (await _users.ExistsByNormalizedEmailAsync(tenant.NormalizedEmail, cancellationToken))
            throw new InvalidOperationException(
                "An account with the tenant email already exists. Resolve the existing account before inviting.");
    }

    private async Task RevokeActiveInvitationsAsync(
        string normalizedEmail,
        CancellationToken cancellationToken)
    {
        foreach (var invitation in await _invitations.GetActiveAsync(normalizedEmail, Now, cancellationToken))
            invitation.RevokedAtUtc = Now;
    }

    private (TenantInvitation Invitation, string Token) BuildInvitation(Tenant tenant, string actor)
    {
        var token = GenerateToken();
        var lifetime = _options.LifetimeHours > 0
            ? TimeSpan.FromHours(_options.LifetimeHours)
            : TimeSpan.FromDays(7);
        var now = Now;

        var invitation = new TenantInvitation
        {
            TenantId = tenant.Id,
            Email = tenant.Email,
            NormalizedEmail = NormalizeEmail(tenant.Email),
            TokenHash = HashToken(token),
            CreatedBy = actor,
            CreatedAtUtc = now,
            ExpiresAtUtc = now.Add(lifetime)
        };

        return (invitation, token);
    }

    private TenantInvitationCreatedDto CreatedDto(TenantInvitation invitation, string token) => new()
    {
        Id = invitation.Id,
        TenantId = invitation.TenantId,
        Email = invitation.Email,
        Token = token,
        AcceptUrl = BuildAcceptUrl(token),
        ExpiresAtUtc = invitation.ExpiresAtUtc
    };

    private bool IsRedeemable(TenantInvitation invitation) =>
        invitation.AcceptedAtUtc is null &&
        invitation.RevokedAtUtc is null &&
        invitation.ExpiresAtUtc > Now;

    private static string NormalizeEmail(string email) => email.Trim().ToUpperInvariant();

    private async Task TrySendInvitationEmailAsync(
        TenantInvitation invitation,
        string token,
        CancellationToken cancellationToken)
    {
        try
        {
            var acceptUrl = BuildAcceptUrl(token);
            var body =
                "You have been invited to access the tenant portal for your rental account.\n\n" +
                $"Set up your account using this single-use link:\n{acceptUrl}\n\n" +
                $"This link expires {invitation.ExpiresAtUtc:yyyy-MM-dd HH:mm} UTC.\n" +
                "If you were not expecting this invitation, you can ignore this message.";

            await _email.SendAsync(
                invitation.Email,
                "Set up your tenant portal account",
                body,
                cancellationToken);
        }
        catch (Exception ex)
        {
            // The invitation is already committed; staff can retry delivery.
            _logger.LogWarning(
                ex,
                "Invitation {InvitationId} was created but the email could not be sent.",
                invitation.Id);
        }
    }

    private string BuildAcceptUrl(string token)
    {
        var baseUrl = _portalOptions.BaseUrl.TrimEnd('/');
        return $"{baseUrl}/accept-invitation?token={Uri.EscapeDataString(token)}";
    }

    private static string GenerateToken() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');

    private static string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
