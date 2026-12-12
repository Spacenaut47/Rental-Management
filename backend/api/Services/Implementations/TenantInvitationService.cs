using System.Security.Cryptography;
using System.Text;
using backend.Domain.Entities;
using backend.Domain.Enums;
using backend.Dtos.Auth;
using backend.Dtos.Common;
using backend.Dtos.TenantInvitations;
using backend.Repositories.Interfaces;
using backend.Services.Auth;
using backend.Services.Interfaces;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class TenantInvitationService : ITenantInvitationService
{
    private static readonly TimeSpan DefaultLifetime = TimeSpan.FromDays(7);

    private const string PendingInvitationMessage =
        "An invitation is already pending for this email address. " +
        "Resend the existing invitation instead of creating a new one.";

    private readonly IUnitOfWork _uow;
    private readonly IPasswordHasher _hasher;
    private readonly ITokenService _tokenService;
    private readonly IAuditLogService _audit;
    private readonly IEmailSender _email;
    private readonly ILogger<TenantInvitationService> _logger;
    private readonly IConfiguration _configuration;
    private readonly TimeSpan _lifetime;

    public TenantInvitationService(
        IUnitOfWork uow,
        IPasswordHasher hasher,
        ITokenService tokenService,
        IAuditLogService audit,
        IEmailSender email,
        ILogger<TenantInvitationService> logger,
        IConfiguration configuration)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _hasher = hasher ?? throw new ArgumentNullException(nameof(hasher));
        _tokenService = tokenService ?? throw new ArgumentNullException(nameof(tokenService));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _email = email ?? throw new ArgumentNullException(nameof(email));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        _configuration = configuration ?? throw new ArgumentNullException(nameof(configuration));

        var configuredHours = configuration.GetValue("TenantInvitations:LifetimeHours", 168);
        _lifetime = configuredHours > 0 ? TimeSpan.FromHours(configuredHours) : DefaultLifetime;
    }

    public async Task<PagedResult<TenantInvitationReadDto>> GetAllAsync(
        PagedQuery paging,
        int? tenantId = null)
    {
        paging.Normalize();

        var query = _uow.GetRepository<TenantInvitation>().Query().AsNoTracking();
        if (tenantId.HasValue)
            query = query.Where(i => i.TenantId == tenantId.Value);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            var normalized = search.ToUpperInvariant();
            query = query.Where(i =>
                i.Email.Contains(search) || i.NormalizedEmail.Contains(normalized));
        }

        var total = await query.CountAsync();
        var entities = await query
            .OrderByDescending(i => i.CreatedAtUtc)
            .ThenByDescending(i => i.Id)
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .ToListAsync();

        return new PagedResult<TenantInvitationReadDto>
        {
            Items = entities.Select(Map).ToList(),
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public async Task<TenantInvitationCreatedDto> CreateAsync(int tenantId, string actor)
    {
        await using var transaction = await _uow.BeginTransactionAsync();

        var tenant = await _uow.GetRepository<Tenant>().GetByIdAsync(tenantId)
            ?? throw new KeyNotFoundException($"Tenant {tenantId} does not exist.");

        await EnsureTenantCanBeInvitedAsync(tenant);

        // Reject duplicates instead of silently revoking the pending link:
        // resending is the explicit way to reissue (see ResendAsync). The
        // check runs inside the Serializable transaction begun above, which
        // serializes concurrent creators on SQLite, and is keyed by the
        // normalized email across all tenant records rather than TenantId.
        await EnsureNoPendingInvitationAsync(NormalizeEmail(tenant.Email));

        var (invitation, token) = BuildInvitation(tenant, actor);
        try
        {
            await _uow.GetRepository<TenantInvitation>().AddAsync(invitation);
            await _uow.SaveChangesAsync();

            await _audit.WriteAsync(
                actor,
                "Created",
                nameof(TenantInvitation),
                invitation.Id,
                invitation.Email);

            if (transaction is not null)
                await transaction.CommitAsync();
        }
        catch (DbUpdateException ex) when (IsConstraintConflict(ex))
        {
            // A concurrent request created the pending invitation first.
            throw new InvalidOperationException(PendingInvitationMessage, ex);
        }

        await TrySendInvitationEmailAsync(invitation, token);

        return new TenantInvitationCreatedDto
        {
            Id = invitation.Id,
            TenantId = invitation.TenantId,
            Email = invitation.Email,
            Token = token,
            AcceptUrl = BuildAcceptUrl(token),
            ExpiresAtUtc = invitation.ExpiresAtUtc
        };
    }

    public async Task<TenantInvitationCreatedDto?> ResendAsync(int invitationId, string actor)
    {
        await using var transaction = await _uow.BeginTransactionAsync();

        var existing = await _uow.GetRepository<TenantInvitation>().GetByIdAsync(invitationId);
        if (existing is null) return null;

        if (existing.AcceptedAtUtc is not null)
            throw new InvalidOperationException("Accepted invitations cannot be resent.");

        var tenant = await _uow.GetRepository<Tenant>().GetByIdAsync(existing.TenantId)
            ?? throw new KeyNotFoundException("The invited tenant no longer exists.");

        await EnsureTenantCanBeInvitedAsync(tenant);
        await RevokeActiveInvitationsAsync(NormalizeEmail(tenant.Email));

        var (invitation, token) = BuildInvitation(tenant, actor);
        await _uow.GetRepository<TenantInvitation>().AddAsync(invitation);
        await _uow.SaveChangesAsync();

        await _audit.WriteAsync(
            actor,
            "Resent",
            nameof(TenantInvitation),
            invitation.Id,
            invitation.Email);

        if (transaction is not null)
            await transaction.CommitAsync();

        await TrySendInvitationEmailAsync(invitation, token);

        return new TenantInvitationCreatedDto
        {
            Id = invitation.Id,
            TenantId = invitation.TenantId,
            Email = invitation.Email,
            Token = token,
            AcceptUrl = BuildAcceptUrl(token),
            ExpiresAtUtc = invitation.ExpiresAtUtc
        };
    }

    public async Task<bool> RevokeAsync(int invitationId, string actor)
    {
        await using var transaction = await _uow.BeginTransactionAsync();

        var repo = _uow.GetRepository<TenantInvitation>();
        var existing = await repo.GetByIdAsync(invitationId);
        if (existing is null) return false;

        if (existing.AcceptedAtUtc is not null)
            throw new InvalidOperationException("Accepted invitations cannot be revoked.");

        if (existing.RevokedAtUtc is null)
        {
            existing.RevokedAtUtc = DateTime.UtcNow;
            repo.Update(existing);
            await _uow.SaveChangesAsync();

            await _audit.WriteAsync(
                actor,
                "Revoked",
                nameof(TenantInvitation),
                existing.Id,
                existing.Email);
        }

        if (transaction is not null)
            await transaction.CommitAsync();

        return true;
    }

    public async Task<TenantInvitationValidationDto?> ValidateAsync(string token)
    {
        if (string.IsNullOrWhiteSpace(token)) return null;

        var invitation = await FindByTokenAsync(token, tracking: false);
        if (invitation?.Tenant is null || !IsRedeemable(invitation)) return null;
        if (invitation.Tenant.UserId.HasValue) return null;

        var emailTaken = await _uow.GetRepository<User>()
            .Query()
            .AnyAsync(u => u.NormalizedEmail == invitation.NormalizedEmail);
        if (emailTaken) return null;

        return new TenantInvitationValidationDto
        {
            FirstName = invitation.Tenant.FirstName,
            LastName = invitation.Tenant.LastName,
            Email = invitation.Email,
            ExpiresAtUtc = invitation.ExpiresAtUtc
        };
    }

    public async Task<AuthResponse> AcceptAsync(TenantInvitationAcceptDto dto)
    {
        await using var transaction = await _uow.BeginTransactionAsync();

        var invitationRepo = _uow.GetRepository<TenantInvitation>();
        var invitation = await invitationRepo.Query()
            .Include(i => i.Tenant)
            .FirstOrDefaultAsync(i => i.TokenHash == HashToken(dto.Token.Trim()));

        if (invitation?.Tenant is null || !IsRedeemable(invitation))
            throw new ArgumentException("Invitation is invalid or has expired.");

        var tenant = invitation.Tenant;
        if (tenant.UserId.HasValue)
            throw new InvalidOperationException("This tenant already has a linked account.");

        var email = invitation.Email.Trim();
        var normalizedEmail = email.ToUpperInvariant();
        var username = dto.Username.Trim();
        var normalizedUsername = username.ToUpperInvariant();

        var users = _uow.GetRepository<User>();
        if (await users.Query().AnyAsync(u => u.NormalizedUsername == normalizedUsername))
            throw new InvalidOperationException("Username already exists.");
        if (await users.Query().AnyAsync(u => u.NormalizedEmail == normalizedEmail))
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

        await users.AddAsync(user);
        await _uow.SaveChangesAsync();

        tenant.UserId = user.Id;
        _uow.GetRepository<Tenant>().Update(tenant);

        invitation.AcceptedAtUtc = DateTime.UtcNow;
        invitation.AcceptedUserId = user.Id;
        invitationRepo.Update(invitation);

        await _uow.SaveChangesAsync();

        await _audit.WriteAsync(
            "invitation",
            "Accepted",
            nameof(TenantInvitation),
            invitation.Id,
            email);

        if (transaction is not null)
            await transaction.CommitAsync();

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
    }

    private async Task EnsureTenantCanBeInvitedAsync(Tenant tenant)
    {
        if (tenant.UserId.HasValue)
            throw new InvalidOperationException("Tenant already has a linked account.");

        var emailTaken = await _uow.GetRepository<User>()
            .Query()
            .AnyAsync(u => u.NormalizedEmail == tenant.NormalizedEmail);
        if (emailTaken)
            throw new InvalidOperationException(
                "An account with the tenant email already exists. Resolve the existing account before inviting.");
    }

    private async Task EnsureNoPendingInvitationAsync(string normalizedEmail)
    {
        var now = DateTime.UtcNow;
        var pending = await _uow.GetRepository<TenantInvitation>().Query()
            .AnyAsync(i =>
                i.NormalizedEmail == normalizedEmail &&
                i.AcceptedAtUtc == null &&
                i.RevokedAtUtc == null &&
                i.ExpiresAtUtc > now);

        if (pending)
            throw new InvalidOperationException(PendingInvitationMessage);
    }

    private async Task RevokeActiveInvitationsAsync(string normalizedEmail)
    {
        var now = DateTime.UtcNow;
        var active = await _uow.GetRepository<TenantInvitation>().Query()
            .Where(i =>
                i.NormalizedEmail == normalizedEmail &&
                i.AcceptedAtUtc == null &&
                i.RevokedAtUtc == null &&
                i.ExpiresAtUtc > now)
            .ToListAsync();

        if (active.Count == 0) return;

        foreach (var invitation in active)
            invitation.RevokedAtUtc = now;

        await _uow.SaveChangesAsync();
    }

    private static string NormalizeEmail(string email) => email.Trim().ToUpperInvariant();

    private static bool IsConstraintConflict(DbUpdateException exception)
        => exception.InnerException is SqliteException { SqliteErrorCode: 19 };

    private async Task<TenantInvitation?> FindByTokenAsync(string token, bool tracking)
    {
        var hash = HashToken(token.Trim());
        IQueryable<TenantInvitation> query = _uow.GetRepository<TenantInvitation>()
            .Query()
            .Include(i => i.Tenant);
        if (!tracking) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(i => i.TokenHash == hash);
    }

    private static bool IsRedeemable(TenantInvitation invitation) =>
        invitation.AcceptedAtUtc is null &&
        invitation.RevokedAtUtc is null &&
        invitation.ExpiresAtUtc > DateTime.UtcNow;

    private (TenantInvitation invitation, string token) BuildInvitation(Tenant tenant, string actor)
    {
        var token = GenerateToken();
        var invitation = new TenantInvitation
        {
            TenantId = tenant.Id,
            Email = tenant.Email,
            NormalizedEmail = NormalizeEmail(tenant.Email),
            TokenHash = HashToken(token),
            CreatedBy = actor,
            CreatedAtUtc = DateTime.UtcNow,
            ExpiresAtUtc = DateTime.UtcNow.Add(_lifetime)
        };

        return (invitation, token);
    }

    private static TenantInvitationReadDto Map(TenantInvitation invitation) => new()
    {
        Id = invitation.Id,
        TenantId = invitation.TenantId,
        Email = invitation.Email,
        CreatedBy = invitation.CreatedBy,
        CreatedAtUtc = invitation.CreatedAtUtc,
        ExpiresAtUtc = invitation.ExpiresAtUtc,
        AcceptedAtUtc = invitation.AcceptedAtUtc,
        RevokedAtUtc = invitation.RevokedAtUtc,
        Status = StatusOf(invitation)
    };

    private static string StatusOf(TenantInvitation invitation)
    {
        if (invitation.AcceptedAtUtc is not null) return "Accepted";
        if (invitation.RevokedAtUtc is not null) return "Revoked";
        if (invitation.ExpiresAtUtc <= DateTime.UtcNow) return "Expired";
        return "Pending";
    }

    private async Task TrySendInvitationEmailAsync(TenantInvitation invitation, string token)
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
                body);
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
        var baseUrl = _configuration["Email:PortalBaseUrl"] ?? "http://localhost:5173";
        return $"{baseUrl.TrimEnd('/')}/accept-invitation?token={Uri.EscapeDataString(token)}";
    }

    private static string GenerateToken() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');

    private static string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
