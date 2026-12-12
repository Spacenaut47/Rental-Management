using System.Security.Cryptography;
using backend.Domain.Entities;
using backend.Domain.Enums;
using backend.Dtos.Common;
using backend.Dtos.Documents;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class LeaseAgreementService : ILeaseAgreementService
{
    private const int DefaultSigningWindowDays = 30;
    private const int DefaultPaymentDueDay = 1;

    private readonly IUnitOfWork _uow;
    private readonly IAuditLogService _audit;
    private readonly TimeSpan _signingWindow;

    public LeaseAgreementService(IUnitOfWork uow, IAuditLogService audit, IConfiguration configuration)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        ArgumentNullException.ThrowIfNull(configuration);

        var configuredDays = configuration.GetValue("Agreements:SigningWindowDays", DefaultSigningWindowDays);
        _signingWindow = TimeSpan.FromDays(configuredDays > 0 ? configuredDays : DefaultSigningWindowDays);
    }

    public async Task<PagedResult<LeaseAgreementReadDto>> GetAllAsync(
        PagedQuery paging,
        string? status,
        int? propertyId,
        int? tenantId,
        int? leaseId,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        await RefreshExpiredAgreementsAsync(cancellationToken);

        var query = _uow.GetRepository<LeaseAgreement>().Query().AsNoTracking();

        if (propertyId.HasValue)
            query = query.Where(a => a.PropertyId == propertyId.Value);
        if (tenantId.HasValue)
            query = query.Where(a => a.TenantId == tenantId.Value);
        if (leaseId.HasValue)
            query = query.Where(a => a.LeaseId == leaseId.Value);

        if (ParseStatus(status) is { } parsedStatus)
            query = query.Where(a => a.Status == parsedStatus);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(a =>
                a.PropertyName.Contains(search) ||
                a.UnitNumber.Contains(search) ||
                a.TenantName.Contains(search) ||
                a.TenantEmail.Contains(search));
        }

        query = paging.SortBy switch
        {
            "startDateUtc" => paging.SortDir == "asc"
                ? query.OrderBy(a => a.StartDateUtc).ThenBy(a => a.Id)
                : query.OrderByDescending(a => a.StartDateUtc).ThenByDescending(a => a.Id),
            "status" => paging.SortDir == "asc"
                ? query.OrderBy(a => a.Status).ThenByDescending(a => a.CreatedAtUtc)
                : query.OrderByDescending(a => a.Status).ThenByDescending(a => a.CreatedAtUtc),
            _ => paging.SortDir == "asc"
                ? query.OrderBy(a => a.CreatedAtUtc).ThenBy(a => a.Id)
                : query.OrderByDescending(a => a.CreatedAtUtc).ThenByDescending(a => a.Id)
        };

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(WithoutContentProjection())
            .ToListAsync(cancellationToken);

        return new PagedResult<LeaseAgreementReadDto>
        {
            Items = items.Select(Map).ToList(),
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public async Task<LeaseAgreementReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        await RefreshExpiredAgreementsAsync(cancellationToken);

        var agreement = await _uow.GetRepository<LeaseAgreement>().Query()
            .AsNoTracking()
            .Select(WithoutContentProjection())
            .FirstOrDefaultAsync(a => a.Id == id, cancellationToken);

        return agreement is null ? null : Map(agreement);
    }

    public async Task<(byte[] Content, string FileName)?> GetPdfAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        var agreement = await _uow.GetRepository<LeaseAgreement>().Query()
            .AsNoTracking()
            .Select(a => new { a.Id, a.Version, a.Content })
            .FirstOrDefaultAsync(a => a.Id == id, cancellationToken);

        return agreement is null
            ? null
            : (agreement.Content, $"lease-agreement-{agreement.Id}-v{agreement.Version}.pdf");
    }

    public async Task<LeaseAgreementReadDto> CreateAsync(
        LeaseAgreementCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var lease = await LoadLeaseAsync(dto.LeaseId, cancellationToken)
            ?? throw new KeyNotFoundException($"Lease {dto.LeaseId} does not exist.");

        var agreement = await BuildAgreementAsync(
            lease,
            actor,
            startDateUtc: dto.StartDateUtc ?? lease.StartDateUtc,
            endDateUtc: dto.EndDateUtc ?? lease.EndDateUtc,
            monthlyRent: dto.MonthlyRent ?? lease.MonthlyRent,
            securityDeposit: dto.SecurityDeposit ?? lease.SecurityDeposit,
            paymentDueDay: dto.PaymentDueDay ?? DefaultPaymentDueDay,
            termsText: dto.TermsText,
            cancellationToken);

        await PersistNewAgreementAsync(agreement, actor, "Created", cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return Map(agreement);
    }

    public async Task<LeaseAgreementReadDto?> UpdateDraftAsync(
        int id,
        LeaseAgreementUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var agreement = await _uow.GetRepository<LeaseAgreement>().GetByIdAsync(id, cancellationToken);
        if (agreement is null) return null;

        if (agreement.Status != LeaseAgreementStatus.Draft)
            throw new InvalidOperationException("Only draft agreements can be edited.");

        agreement.StartDateUtc = dto.StartDateUtc;
        agreement.EndDateUtc = dto.EndDateUtc;
        agreement.MonthlyRent = dto.MonthlyRent;
        agreement.SecurityDeposit = dto.SecurityDeposit;
        agreement.PaymentDueDay = dto.PaymentDueDay;
        agreement.TermsText = dto.TermsText.Trim();
        agreement.UpdatedAtUtc = DateTime.UtcNow;
        RegeneratePdf(agreement);

        _uow.GetRepository<LeaseAgreement>().Update(agreement);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Updated",
            nameof(LeaseAgreement),
            agreement.Id,
            $"Agreement draft updated (version {agreement.Version})",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return Map(agreement);
    }

    public async Task<LeaseAgreementReadDto?> IssueAsync(
        int id,
        LeaseAgreementIssueDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var agreement = await _uow.GetRepository<LeaseAgreement>().GetByIdAsync(id, cancellationToken);
        if (agreement is null) return null;

        if (agreement.Status != LeaseAgreementStatus.Draft)
            throw new InvalidOperationException("Only draft agreements can be issued for signature.");

        var now = DateTime.UtcNow;
        agreement.ManagerSignerName = string.IsNullOrWhiteSpace(dto.ManagerSignerName)
            ? actor
            : dto.ManagerSignerName.Trim();
        agreement.ManagerSignedAtUtc = now;
        agreement.IssuedAtUtc = now;
        agreement.ExpiresAtUtc = now.Add(_signingWindow);
        agreement.Status = LeaseAgreementStatus.PendingSignature;
        agreement.UpdatedAtUtc = now;
        RegeneratePdf(agreement);

        _uow.GetRepository<LeaseAgreement>().Update(agreement);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Issued",
            nameof(LeaseAgreement),
            agreement.Id,
            $"Issued for tenant signature (expires {agreement.ExpiresAtUtc:yyyy-MM-dd})",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return Map(agreement);
    }

    public async Task<LeaseAgreementReadDto?> VoidAsync(
        int id,
        LeaseAgreementVoidDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var agreement = await _uow.GetRepository<LeaseAgreement>().GetByIdAsync(id, cancellationToken);
        if (agreement is null) return null;

        if (agreement.Status == LeaseAgreementStatus.Void)
            throw new InvalidOperationException("Agreement is already void.");

        var now = DateTime.UtcNow;
        agreement.Status = LeaseAgreementStatus.Void;
        agreement.VoidedAtUtc = now;
        agreement.VoidReason = dto.Reason.Trim();
        agreement.UpdatedAtUtc = now;
        // Content is intentionally untouched: voiding is a lifecycle event,
        // not an edit, so the document (and its hash) stay exactly as issued.

        _uow.GetRepository<LeaseAgreement>().Update(agreement);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Voided",
            nameof(LeaseAgreement),
            agreement.Id,
            $"Voided: {agreement.VoidReason}",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return Map(agreement);
    }

    public async Task<LeaseAgreementReadDto?> RenewAsync(
        int sourceAgreementId,
        LeaseAgreementRenewDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await RefreshExpiredAgreementsAsync(cancellationToken);

        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var source = await _uow.GetRepository<LeaseAgreement>().Query()
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == sourceAgreementId, cancellationToken);
        if (source is null) return null;

        // Only terminal signed/expired agreements may be renewed. Drafts,
        // pending signatures, and void agreements are rejected so a renewal
        // can never fork an in-flight agreement.
        if (source.Status is not (LeaseAgreementStatus.Signed or LeaseAgreementStatus.Expired))
            throw new InvalidOperationException(
                "Only signed or expired agreements can be renewed.");

        var lease = await LoadLeaseAsync(source.LeaseId, cancellationToken)
            ?? throw new KeyNotFoundException($"Lease {source.LeaseId} does not exist.");

        var duration = lease.EndDateUtc - lease.StartDateUtc;
        var startDateUtc = dto.StartDateUtc ?? source.EndDateUtc;
        var endDateUtc = dto.EndDateUtc ?? startDateUtc.Add(duration);

        // Inherit the source terms unless replacement terms were supplied;
        // custom clauses must never silently revert to generic defaults.
        var termsText = string.IsNullOrWhiteSpace(dto.TermsText)
            ? source.TermsText
            : dto.TermsText;

        var agreement = await BuildAgreementAsync(
            lease,
            actor,
            startDateUtc: startDateUtc,
            endDateUtc: endDateUtc,
            monthlyRent: dto.MonthlyRent ?? source.MonthlyRent,
            securityDeposit: dto.SecurityDeposit ?? source.SecurityDeposit,
            paymentDueDay: dto.PaymentDueDay ?? source.PaymentDueDay,
            termsText: termsText,
            cancellationToken);

        await PersistNewAgreementAsync(agreement, actor, "Renewed", cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return Map(agreement);
    }

    public async Task<PagedResult<LeaseAgreementReadDto>> GetForTenantAsync(
        int userId,
        PagedQuery paging,
        string? status,
        CancellationToken cancellationToken = default)
    {
        var tenant = await ResolveTenantAsync(userId, cancellationToken);
        await RefreshExpiredAgreementsAsync(cancellationToken);
        paging.Normalize();

        var query = _uow.GetRepository<LeaseAgreement>().Query()
            .AsNoTracking()
            .Where(a => a.TenantId == tenant.Id);

        if (ParseStatus(status) is { } parsedStatus)
            query = query.Where(a => a.Status == parsedStatus);

        var total = await query.CountAsync(cancellationToken);
        var agreements = await query
            .OrderByDescending(a => a.CreatedAtUtc)
            .ThenByDescending(a => a.Id)
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(WithoutContentProjection())
            .ToListAsync(cancellationToken);

        return new PagedResult<LeaseAgreementReadDto>
        {
            Items = agreements.Select(Map).ToList(),
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public async Task<LeaseAgreementReadDto?> GetForTenantByIdAsync(
        int userId,
        int id,
        CancellationToken cancellationToken = default)
    {
        var tenant = await ResolveTenantAsync(userId, cancellationToken);
        await RefreshExpiredAgreementsAsync(cancellationToken);

        var agreement = await _uow.GetRepository<LeaseAgreement>().Query()
            .AsNoTracking()
            .Select(WithoutContentProjection())
            .FirstOrDefaultAsync(a => a.Id == id && a.TenantId == tenant.Id, cancellationToken);

        return agreement is null ? null : Map(agreement);
    }

    public async Task<(byte[] Content, string FileName)?> GetForTenantPdfAsync(
        int userId,
        int id,
        CancellationToken cancellationToken = default)
    {
        var tenant = await ResolveTenantAsync(userId, cancellationToken);

        var agreement = await _uow.GetRepository<LeaseAgreement>().Query()
            .AsNoTracking()
            .Select(a => new { a.Id, a.TenantId, a.Version, a.Content })
            .FirstOrDefaultAsync(a => a.Id == id, cancellationToken);

        if (agreement is null || agreement.TenantId != tenant.Id)
            return null;

        return (agreement.Content, $"lease-agreement-{agreement.Id}-v{agreement.Version}.pdf");
    }

    public async Task<LeaseAgreementReadDto?> SignByTenantAsync(
        int userId,
        int id,
        TenantSignAgreementDto dto,
        CancellationToken cancellationToken = default)
    {
        var (user, tenant) = await ResolveUserAndTenantAsync(userId, cancellationToken);
        await RefreshExpiredAgreementsAsync(cancellationToken);

        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var agreement = await _uow.GetRepository<LeaseAgreement>().GetByIdAsync(id, cancellationToken);
        if (agreement is null || agreement.TenantId != tenant.Id)
            return null;

        // Authoritative expiry re-check inside the signing transaction: the
        // pre-transaction refresh can race the expiry boundary, so a request
        // landing exactly at/after ExpiresAtUtc must transition and fail here,
        // serialized against any concurrent expiry processing.
        if (agreement.Status == LeaseAgreementStatus.PendingSignature &&
            agreement.ExpiresAtUtc is { } expiry && expiry <= DateTime.UtcNow)
        {
            agreement.Status = LeaseAgreementStatus.Expired;
            agreement.UpdatedAtUtc = DateTime.UtcNow;
            _uow.GetRepository<LeaseAgreement>().Update(agreement);
            await _uow.SaveChangesWithAuditAsync(
                _audit,
                "system",
                "Expired",
                nameof(LeaseAgreement),
                agreement.Id,
                "Signing window expired",
                cancellationToken);

            if (transaction is not null)
                await transaction.CommitAsync(cancellationToken);

            throw new InvalidOperationException(
                "This agreement has expired and can no longer be signed.");
        }

        if (agreement.Status == LeaseAgreementStatus.Expired)
            throw new InvalidOperationException("This agreement has expired and can no longer be signed.");

        if (agreement.Status != LeaseAgreementStatus.PendingSignature)
            throw new InvalidOperationException("Agreement is not pending tenant signature.");

        var now = DateTime.UtcNow;
        agreement.TenantSignerName = dto.SignerName.Trim();
        agreement.TenantSignedAtUtc = now;
        agreement.TenantConsentAtUtc = now;
        agreement.TenantConsentText = LeaseAgreementPdfGenerator.ConsentTextFor(agreement);
        agreement.Status = LeaseAgreementStatus.Signed;
        agreement.UpdatedAtUtc = now;
        // Finalize the document: the signed PDF (both signatures + consent)
        // becomes immutable from this point.
        RegeneratePdf(agreement);

        _uow.GetRepository<LeaseAgreement>().Update(agreement);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            user.Username,
            "Signed",
            nameof(LeaseAgreement),
            agreement.Id,
            $"Signed by {agreement.TenantSignerName} (version {agreement.Version}, sha256 {agreement.ContentSha256})",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return Map(agreement);
    }

    private async Task<Lease?> LoadLeaseAsync(int leaseId, CancellationToken cancellationToken)
    {
        return await _uow.GetRepository<Lease>().Query()
            .Include(l => l.Unit).ThenInclude(u => u!.Property)
            .Include(l => l.Tenant)
            .FirstOrDefaultAsync(l => l.Id == leaseId, cancellationToken);
    }

    private async Task<LeaseAgreement> BuildAgreementAsync(
        Lease lease,
        string actor,
        DateTime startDateUtc,
        DateTime endDateUtc,
        decimal monthlyRent,
        decimal securityDeposit,
        int paymentDueDay,
        string? termsText,
        CancellationToken cancellationToken)
    {
        var lastVersion = await _uow.GetRepository<LeaseAgreement>().Query()
            .Where(a => a.LeaseId == lease.Id)
            .Select(a => (int?)a.Version)
            .OrderByDescending(v => v)
            .FirstOrDefaultAsync(cancellationToken);

        // Validate the fully resolved values (after lease defaults and any
        // partial overrides have been applied), not just the raw DTO.
        if (startDateUtc >= endDateUtc)
            throw new ArgumentException("Start must be before End.");

        var agreement = new LeaseAgreement
        {
            LeaseId = lease.Id,
            TenantId = lease.TenantId,
            PropertyId = lease.Unit!.PropertyId,
            UnitId = lease.UnitId,
            Status = LeaseAgreementStatus.Draft,
            Version = (lastVersion ?? 0) + 1,
            PropertyName = lease.Unit.Property!.Name,
            PropertyAddressLine1 = lease.Unit.Property.AddressLine1,
            PropertyAddressLine2 = lease.Unit.Property.AddressLine2,
            City = lease.Unit.Property.City,
            State = lease.Unit.Property.State,
            Zip = lease.Unit.Property.Zip,
            Country = lease.Unit.Property.Country,
            UnitNumber = lease.Unit.UnitNumber,
            TenantName = $"{lease.Tenant!.FirstName} {lease.Tenant.LastName}".Trim(),
            TenantEmail = lease.Tenant.Email,
            StartDateUtc = startDateUtc,
            EndDateUtc = endDateUtc,
            MonthlyRent = monthlyRent,
            SecurityDeposit = securityDeposit,
            PaymentDueDay = paymentDueDay,
            TermsText = string.IsNullOrWhiteSpace(termsText)
                ? DefaultTerms(paymentDueDay)
                : termsText.Trim(),
            ContentSha256 = string.Empty,
            CreatedBy = actor
        };

        // The PDF is generated in PersistNewAgreementAsync after the first
        // save assigns the database ID, so the rendered document carries the
        // correct agreement number.
        return agreement;
    }

    private async Task PersistNewAgreementAsync(
        LeaseAgreement agreement,
        string actor,
        string action,
        CancellationToken cancellationToken)
    {
        await _uow.GetRepository<LeaseAgreement>().AddAsync(agreement, cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);

        // Now that the ID exists, render the PDF with the correct agreement
        // number and persist content + hash in the same transaction. Any
        // failure here (including audit) rolls back the whole creation.
        RegeneratePdf(agreement);
        await _uow.SaveChangesAsync(cancellationToken);

        await _audit.WriteAsync(
            actor,
            action,
            nameof(LeaseAgreement),
            agreement.Id,
            $"Agreement for lease {agreement.LeaseId} (version {agreement.Version})",
            cancellationToken);
    }

    private async Task RefreshExpiredAgreementsAsync(CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;

        // Fetch only IDs — never materialize agreements (and their PDF blobs)
        // just to flip a status. The Serializable transaction serializes
        // against concurrent signing/expiry so each expiry is processed once.
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var expiredIds = await _uow.GetRepository<LeaseAgreement>().Query()
            .Where(a => a.Status == LeaseAgreementStatus.PendingSignature &&
                        a.ExpiresAtUtc != null &&
                        a.ExpiresAtUtc <= now)
            .Select(a => a.Id)
            .ToListAsync(cancellationToken);

        if (expiredIds.Count == 0)
            return;

        var updated = await _uow.GetRepository<LeaseAgreement>().Query()
            .Where(a => expiredIds.Contains(a.Id) &&
                        a.Status == LeaseAgreementStatus.PendingSignature)
            .ExecuteUpdateAsync(
                setters => setters
                    .SetProperty(a => a.Status, LeaseAgreementStatus.Expired)
                    .SetProperty(a => a.UpdatedAtUtc, now),
                cancellationToken);

        if (updated == 0)
            return;

        foreach (var id in expiredIds)
        {
            await _audit.AddAsync(
                "system",
                "Expired",
                nameof(LeaseAgreement),
                id,
                "Signing window expired",
                cancellationToken);
        }

        await _uow.SaveChangesAsync(cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);
    }

    /// <summary>
    /// Entity projection excluding the PDF <c>Content</c> blob, for metadata
    /// reads (lists/details). PDF bytes are fetched only by the dedicated PDF
    /// endpoints.
    /// </summary>
    private static System.Linq.Expressions.Expression<Func<LeaseAgreement, LeaseAgreement>>
        WithoutContentProjection() =>
        a => new LeaseAgreement
        {
            Id = a.Id,
            LeaseId = a.LeaseId,
            TenantId = a.TenantId,
            PropertyId = a.PropertyId,
            UnitId = a.UnitId,
            Status = a.Status,
            Version = a.Version,
            PropertyName = a.PropertyName,
            PropertyAddressLine1 = a.PropertyAddressLine1,
            PropertyAddressLine2 = a.PropertyAddressLine2,
            City = a.City,
            State = a.State,
            Zip = a.Zip,
            Country = a.Country,
            UnitNumber = a.UnitNumber,
            TenantName = a.TenantName,
            TenantEmail = a.TenantEmail,
            StartDateUtc = a.StartDateUtc,
            EndDateUtc = a.EndDateUtc,
            MonthlyRent = a.MonthlyRent,
            SecurityDeposit = a.SecurityDeposit,
            PaymentDueDay = a.PaymentDueDay,
            TermsText = a.TermsText,
            ContentSha256 = a.ContentSha256,
            IssuedAtUtc = a.IssuedAtUtc,
            ExpiresAtUtc = a.ExpiresAtUtc,
            ManagerSignerName = a.ManagerSignerName,
            ManagerSignedAtUtc = a.ManagerSignedAtUtc,
            TenantSignerName = a.TenantSignerName,
            TenantSignedAtUtc = a.TenantSignedAtUtc,
            TenantConsentText = a.TenantConsentText,
            TenantConsentAtUtc = a.TenantConsentAtUtc,
            VoidedAtUtc = a.VoidedAtUtc,
            VoidReason = a.VoidReason,
            CreatedBy = a.CreatedBy,
            CreatedAtUtc = a.CreatedAtUtc,
            UpdatedAtUtc = a.UpdatedAtUtc
        };

    private async Task<Tenant> ResolveTenantAsync(int userId, CancellationToken cancellationToken)
        => (await ResolveUserAndTenantAsync(userId, cancellationToken)).Tenant;

    private async Task<(User User, Tenant Tenant)> ResolveUserAndTenantAsync(
        int userId,
        CancellationToken cancellationToken)
    {
        var user = await _uow.GetRepository<User>().GetByIdAsync(userId, cancellationToken)
            ?? throw new UnauthorizedAccessException();
        if (user.Role != RoleType.Tenant)
            throw new UnauthorizedAccessException();

        var tenant = await _uow.GetRepository<Tenant>().Query()
            .FirstOrDefaultAsync(t => t.UserId == userId, cancellationToken)
            ?? throw new UnauthorizedAccessException();

        return (user, tenant);
    }

    private static void RegeneratePdf(LeaseAgreement agreement)
    {
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.PropertyName, "Property name");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.PropertyAddressLine1, "Address line 1");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.PropertyAddressLine2, "Address line 2");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.City, "City");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.State, "State");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.Zip, "Zip");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.Country, "Country");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.UnitNumber, "Unit number");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.TenantName, "Tenant name");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.TenantEmail, "Tenant email");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.TermsText, "Terms");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.ManagerSignerName, "Manager signer name");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.TenantSignerName, "Tenant signer name");
        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.TenantConsentText, "Tenant consent");

        agreement.Content = LeaseAgreementPdfGenerator.Generate(agreement);
        agreement.ContentSha256 = Convert.ToHexString(SHA256.HashData(agreement.Content));
    }

    private static LeaseAgreementStatus? ParseStatus(string? status)
    {
        if (string.IsNullOrWhiteSpace(status))
            return null;

        return Enum.TryParse<LeaseAgreementStatus>(status, ignoreCase: true, out var parsed)
            ? parsed
            : throw new ArgumentException($"Invalid status '{status}'.", nameof(status));
    }

    private static string DefaultTerms(int paymentDueDay) =>
        "1. Rent and payment. Rent is payable monthly and is due on or before " +
        $"day {paymentDueDay} of each month, unless otherwise agreed in writing. " +
        "Payments should reference the unit number and be made by an agreed method.\n\n" +
        "2. Security deposit. The security deposit will be held for the duration of the tenancy and " +
        "dealt with in accordance with applicable law at the end of the lease.\n\n" +
        "3. Use of the property. The tenant will use the unit only as a private residence, keep it " +
        "clean and in good repair, and not use it for unlawful purposes.\n\n" +
        "4. Repairs and maintenance. The tenant will promptly report defects and faults to the " +
        "property manager. The manager will arrange repairs that are the landlord's responsibility " +
        "under the lease and applicable law.\n\n" +
        "5. Assignment and sharing. The tenant will not assign this agreement or sublet the unit " +
        "without the manager's prior written consent.\n\n" +
        "6. Entry and inspections. The manager may enter the unit for inspections and repairs on " +
        "reasonable notice, except in emergencies.\n\n" +
        "7. Ending the lease. This lease ends on the end date shown above unless renewed or " +
        "terminated earlier in accordance with its terms and applicable law.\n\n" +
        "8. Notices. Notices under this agreement may be given in writing to the addresses " +
        "recorded for the parties.";

    private static LeaseAgreementReadDto Map(LeaseAgreement agreement) => new()
    {
        Id = agreement.Id,
        LeaseId = agreement.LeaseId,
        TenantId = agreement.TenantId,
        PropertyId = agreement.PropertyId,
        UnitId = agreement.UnitId,
        Status = agreement.Status.ToString(),
        Version = agreement.Version,
        PropertyName = agreement.PropertyName,
        UnitNumber = agreement.UnitNumber,
        TenantName = agreement.TenantName,
        TenantEmail = agreement.TenantEmail,
        StartDateUtc = agreement.StartDateUtc,
        EndDateUtc = agreement.EndDateUtc,
        MonthlyRent = agreement.MonthlyRent,
        SecurityDeposit = agreement.SecurityDeposit,
        PaymentDueDay = agreement.PaymentDueDay,
        TermsText = agreement.TermsText,
        ContentSha256 = agreement.ContentSha256,
        IssuedAtUtc = agreement.IssuedAtUtc,
        ExpiresAtUtc = agreement.ExpiresAtUtc,
        ManagerSignerName = agreement.ManagerSignerName,
        ManagerSignedAtUtc = agreement.ManagerSignedAtUtc,
        TenantSignerName = agreement.TenantSignerName,
        TenantSignedAtUtc = agreement.TenantSignedAtUtc,
        TenantConsentText = agreement.TenantConsentText,
        TenantConsentAtUtc = agreement.TenantConsentAtUtc,
        VoidedAtUtc = agreement.VoidedAtUtc,
        VoidReason = agreement.VoidReason,
        CreatedBy = agreement.CreatedBy,
        CreatedAtUtc = agreement.CreatedAtUtc,
        UpdatedAtUtc = agreement.UpdatedAtUtc
    };
}
