using System.Security.Cryptography;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Common;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Documents;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Services;

public sealed class LeaseAgreementService : ILeaseAgreementService
{
    private const int DefaultPaymentDueDay = 1;

    private readonly ILeaseAgreementStore _store;
    private readonly ILeaseAgreementQueries _queries;
    private readonly ILeaseStore _leases;
    private readonly IUserStore _users;
    private readonly ITenantStore _tenants;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly TimeProvider _timeProvider;
    private readonly TimeSpan _signingWindow;

    public LeaseAgreementService(
        ILeaseAgreementStore store,
        ILeaseAgreementQueries queries,
        ILeaseStore leases,
        IUserStore users,
        ITenantStore tenants,
        IUnitOfWork uow,
        IAuditLogWriter audit,
        TimeProvider timeProvider,
        LeaseAgreementOptions options)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _leases = leases ?? throw new ArgumentNullException(nameof(leases));
        _users = users ?? throw new ArgumentNullException(nameof(users));
        _tenants = tenants ?? throw new ArgumentNullException(nameof(tenants));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
        ArgumentNullException.ThrowIfNull(options);

        var configuredDays = options.SigningWindowDays;
        _signingWindow = TimeSpan.FromDays(configuredDays > 0 ? configuredDays : 30);
    }

    public Task<PagedResult<LeaseAgreementReadDto>> GetAllAsync(
        PagedQuery paging,
        string? status,
        int? propertyId,
        int? tenantId,
        int? leaseId,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(paging, status, propertyId, tenantId, leaseId, cancellationToken);

    public Task<LeaseAgreementReadDto?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _queries.GetByIdAsync(id, cancellationToken);

    public async Task<AgreementPdfResult?> GetPdfAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        var pdf = await _store.GetPdfAsync(id, cancellationToken);
        return pdf is null
            ? null
            : new AgreementPdfResult(pdf.Content, pdf.FileName, pdf.ContentSha256, pdf.IsImmutable);
    }

    public Task<LeaseAgreementReadDto> CreateAsync(
        LeaseAgreementCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var lease = await _leases.GetWithDetailsAsync(dto.LeaseId, ct)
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
                ct);

            await PersistNewAgreementAsync(agreement, actor, "Created", ct);
            return Map(agreement);
        }, cancellationToken);

    public Task<LeaseAgreementReadDto?> UpdateDraftAsync(
        int id,
        LeaseAgreementUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<LeaseAgreementReadDto?>(async ct =>
        {
            var agreement = await _store.GetByIdAsync(id, ct);
            if (agreement is null) return null;

            if (agreement.Status != LeaseAgreementStatus.Draft)
                throw new InvalidOperationException("Only draft agreements can be edited.");

            if (dto.StartDateUtc >= dto.EndDateUtc)
                throw new ArgumentException("Start must be before End.");

            agreement.StartDateUtc = dto.StartDateUtc;
            agreement.EndDateUtc = dto.EndDateUtc;
            agreement.MonthlyRent = dto.MonthlyRent;
            agreement.SecurityDeposit = dto.SecurityDeposit;
            agreement.PaymentDueDay = dto.PaymentDueDay;
            agreement.TermsText = dto.TermsText.Trim();
            agreement.UpdatedAtUtc = Now;
            RegeneratePdf(agreement);

            await _audit.AddAsync(
                actor,
                "Updated",
                nameof(LeaseAgreement),
                agreement.Id,
                $"Agreement draft updated (version {agreement.Version})",
                ct);
            await _uow.SaveChangesAsync(ct);

            return Map(agreement);
        }, cancellationToken);

    public Task<LeaseAgreementReadDto?> IssueAsync(
        int id,
        LeaseAgreementIssueDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<LeaseAgreementReadDto?>(async ct =>
        {
            var agreement = await _store.GetByIdAsync(id, ct);
            if (agreement is null) return null;

            if (agreement.Status != LeaseAgreementStatus.Draft)
                throw new InvalidOperationException("Only draft agreements can be issued for signature.");

            var now = Now;
            agreement.ManagerSignerName = string.IsNullOrWhiteSpace(dto.ManagerSignerName)
                ? actor
                : dto.ManagerSignerName.Trim();
            agreement.ManagerSignedAtUtc = now;
            agreement.IssuedAtUtc = now;
            agreement.ExpiresAtUtc = now.Add(_signingWindow);
            agreement.Status = LeaseAgreementStatus.PendingSignature;
            agreement.UpdatedAtUtc = now;
            RegeneratePdf(agreement);

            await _audit.AddAsync(
                actor,
                "Issued",
                nameof(LeaseAgreement),
                agreement.Id,
                $"Issued for tenant signature (expires {agreement.ExpiresAtUtc:yyyy-MM-dd})",
                ct);
            await _uow.SaveChangesAsync(ct);

            return Map(agreement);
        }, cancellationToken);

    public Task<LeaseAgreementReadDto?> VoidAsync(
        int id,
        LeaseAgreementVoidDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<LeaseAgreementReadDto?>(async ct =>
        {
            var agreement = await _store.GetByIdAsync(id, ct);
            if (agreement is null) return null;

            if (agreement.Status == LeaseAgreementStatus.Void)
                throw new InvalidOperationException("Agreement is already void.");

            var now = Now;
            agreement.Status = LeaseAgreementStatus.Void;
            agreement.VoidedAtUtc = now;
            agreement.VoidReason = dto.Reason.Trim();
            agreement.UpdatedAtUtc = now;
            // Content is intentionally untouched: voiding is a lifecycle event,
            // not an edit, so the document (and its hash) stay exactly as issued.

            await _audit.AddAsync(
                actor,
                "Voided",
                nameof(LeaseAgreement),
                agreement.Id,
                $"Voided: {agreement.VoidReason}",
                ct);
            await _uow.SaveChangesAsync(ct);

            return Map(agreement);
        }, cancellationToken);

    public Task<LeaseAgreementReadDto?> RenewAsync(
        int sourceAgreementId,
        LeaseAgreementRenewDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<LeaseAgreementReadDto?>(async ct =>
        {
            var source = await _store.GetSnapshotAsync(sourceAgreementId, ct);
            if (source is null) return null;

            var now = Now;
            if (source.Status == LeaseAgreementStatus.PendingSignature &&
                source.ExpiresAtUtc is { } expiry &&
                expiry <= now)
            {
                // Commands still reconcile an expired signing window so renewals
                // observe the same terminal state the worker would persist.
                var expiredIds = await _store.MarkExpiredAsync([source.Id], now, ct);
                if (expiredIds.Count > 0)
                {
                    await _audit.AddAsync(
                        "system",
                        "Expired",
                        nameof(LeaseAgreement),
                        source.Id,
                        "Signing window expired",
                        ct);
                    await _uow.SaveChangesAsync(ct);

                    source.Status = LeaseAgreementStatus.Expired;
                }
                else
                {
                    // The agreement changed state concurrently (for example it
                    // was signed or voided); evaluate its real current state.
                    source = await _store.GetSnapshotAsync(sourceAgreementId, ct);
                    if (source is null) return null;
                }
            }

            // Only terminal signed/expired agreements may be renewed. Drafts,
            // pending signatures, and void agreements are rejected so a renewal
            // can never fork an in-flight agreement.
            if (source.Status is not (LeaseAgreementStatus.Signed or LeaseAgreementStatus.Expired))
                throw new InvalidOperationException(
                    "Only signed or expired agreements can be renewed.");

            var lease = await _leases.GetWithDetailsAsync(source.LeaseId, ct)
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
                ct);

            await PersistNewAgreementAsync(agreement, actor, "Renewed", ct);
            return Map(agreement);
        }, cancellationToken);

    public async Task<PagedResult<LeaseAgreementReadDto>> GetForTenantAsync(
        int userId,
        PagedQuery paging,
        string? status,
        CancellationToken cancellationToken = default)
    {
        var tenant = await ResolveTenantAsync(userId, cancellationToken);
        return await _queries.GetForTenantAsync(tenant.Id, paging, status, cancellationToken);
    }

    public async Task<LeaseAgreementReadDto?> GetForTenantByIdAsync(
        int userId,
        int id,
        CancellationToken cancellationToken = default)
    {
        var tenant = await ResolveTenantAsync(userId, cancellationToken);
        return await _queries.GetForTenantByIdAsync(tenant.Id, id, cancellationToken);
    }

    public async Task<AgreementPdfResult?> GetForTenantPdfAsync(
        int userId,
        int id,
        CancellationToken cancellationToken = default)
    {
        var tenant = await ResolveTenantAsync(userId, cancellationToken);
        var pdf = await _store.GetPdfAsync(id, cancellationToken);
        return pdf is null || pdf.TenantId != tenant.Id
            ? null
            : new AgreementPdfResult(pdf.Content, pdf.FileName, pdf.ContentSha256, pdf.IsImmutable);
    }

    public async Task<LeaseAgreementReadDto?> SignByTenantAsync(
        int userId,
        int id,
        TenantSignAgreementDto dto,
        CancellationToken cancellationToken = default)
    {
        var user = await _users.GetByIdAsync(userId, cancellationToken)
            ?? throw new UnauthorizedAccessException();
        if (user.Role != RoleType.Tenant)
            throw new UnauthorizedAccessException();

        var tenant = await _tenants.FindByUserIdAsync(userId, cancellationToken)
            ?? throw new UnauthorizedAccessException();

        var result = await _uow.ExecuteInTransactionAsync<SignResult>(async ct =>
        {
            var agreement = await _store.GetByIdAsync(id, ct);
            if (agreement is null || agreement.TenantId != tenant.Id)
                return new SignResult(null, false);

            var now = Now;

            // Authoritative expiry re-check inside the signing transaction: the
            // background refresh can race the expiry boundary, so a request
            // landing exactly at/after ExpiresAtUtc must transition and fail here,
            // serialized against any concurrent expiry processing.
            if (agreement.Status == LeaseAgreementStatus.PendingSignature &&
                agreement.ExpiresAtUtc is { } expiry &&
                expiry <= now)
            {
                agreement.Status = LeaseAgreementStatus.Expired;
                agreement.UpdatedAtUtc = now;

                await _audit.AddAsync(
                    "system",
                    "Expired",
                    nameof(LeaseAgreement),
                    agreement.Id,
                    "Signing window expired",
                    ct);
                await _uow.SaveChangesAsync(ct);

                return new SignResult(null, true);
            }

            if (agreement.Status == LeaseAgreementStatus.Expired)
                throw new InvalidOperationException(
                    "This agreement has expired and can no longer be signed.");

            if (agreement.Status != LeaseAgreementStatus.PendingSignature)
                throw new InvalidOperationException("Agreement is not pending tenant signature.");

            agreement.TenantSignerName = dto.SignerName.Trim();
            agreement.TenantSignedAtUtc = now;
            agreement.TenantConsentAtUtc = now;
            agreement.TenantConsentText = LeaseAgreementPdfGenerator.ConsentTextFor(agreement);
            agreement.Status = LeaseAgreementStatus.Signed;
            agreement.UpdatedAtUtc = now;
            // Finalize the document: the signed PDF (both signatures + consent)
            // becomes immutable from this point.
            RegeneratePdf(agreement);

            await _audit.AddAsync(
                user.Username,
                "Signed",
                nameof(LeaseAgreement),
                agreement.Id,
                $"Signed by {agreement.TenantSignerName} (version {agreement.Version}, sha256 {agreement.ContentSha256})",
                ct);
            await _uow.SaveChangesAsync(ct);

            return new SignResult(Map(agreement), false);
        }, cancellationToken);

        if (result.Expired)
            throw new InvalidOperationException(
                "This agreement has expired and can no longer be signed.");

        return result.Agreement;
    }

    private DateTime Now => _timeProvider.GetUtcNow().UtcDateTime;

    private Task<Tenant> ResolveTenantAsync(int userId, CancellationToken cancellationToken)
        => ResolveTenantCoreAsync(userId, cancellationToken);

    private async Task<Tenant> ResolveTenantCoreAsync(int userId, CancellationToken cancellationToken)
    {
        var user = await _users.GetByIdAsync(userId, cancellationToken)
            ?? throw new UnauthorizedAccessException();
        if (user.Role != RoleType.Tenant)
            throw new UnauthorizedAccessException();

        return await _tenants.FindByUserIdAsync(userId, cancellationToken)
            ?? throw new UnauthorizedAccessException();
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
        var nextVersion = await _store.GetNextVersionAsync(lease.Id, cancellationToken);

        // Validate the fully resolved values (after lease defaults and any
        // partial overrides have been applied), not just the raw DTO.
        if (startDateUtc >= endDateUtc)
            throw new ArgumentException("Start must be before End.");

        var primaryLeaseTenant = lease.LeaseTenants
            .OrderBy(lt => lt.Role)
            .ThenBy(lt => lt.TenantId)
            .FirstOrDefault()
            ?? throw new InvalidOperationException("Lease has no assigned tenant.");

        return new LeaseAgreement
        {
            LeaseId = lease.Id,
            TenantId = primaryLeaseTenant.TenantId,
            PropertyId = lease.Unit!.PropertyId,
            UnitId = lease.UnitId,
            Status = LeaseAgreementStatus.Draft,
            Version = nextVersion,
            PropertyName = lease.Unit.Property!.Name,
            PropertyAddressLine1 = lease.Unit.Property.AddressLine1,
            PropertyAddressLine2 = lease.Unit.Property.AddressLine2,
            City = lease.Unit.Property.City,
            State = lease.Unit.Property.State,
            Zip = lease.Unit.Property.Zip,
            Country = lease.Unit.Property.Country,
            UnitNumber = lease.Unit.UnitNumber,
            TenantName = $"{primaryLeaseTenant.Tenant!.FirstName} {primaryLeaseTenant.Tenant.LastName}".Trim(),
            TenantEmail = primaryLeaseTenant.Tenant.Email,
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
    }

    private async Task PersistNewAgreementAsync(
        LeaseAgreement agreement,
        string actor,
        string action,
        CancellationToken cancellationToken)
    {
        _store.Add(agreement);
        await _uow.SaveChangesAsync(cancellationToken);

        // Now that the ID exists, render the PDF with the correct agreement
        // number and persist content + hash in the same transaction. Any
        // failure here (including audit) rolls back the whole creation.
        RegeneratePdf(agreement);

        await _audit.AddAsync(
            actor,
            action,
            nameof(LeaseAgreement),
            agreement.Id,
            $"Agreement for lease {agreement.LeaseId} (version {agreement.Version})",
            cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);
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

    private sealed record SignResult(LeaseAgreementReadDto? Agreement, bool Expired);
}
