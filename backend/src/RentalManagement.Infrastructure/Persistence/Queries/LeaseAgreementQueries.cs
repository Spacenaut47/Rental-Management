using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Documents;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class LeaseAgreementQueries : ILeaseAgreementQueries
{
    private readonly AppDbContext _db;

    public LeaseAgreementQueries(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public async Task<PagedResult<LeaseAgreementReadDto>> GetPagedAsync(
        PagedQuery paging,
        string? status,
        int? propertyId,
        int? tenantId,
        int? leaseId,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var query = _db.LeaseAgreements.AsNoTracking();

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

    public async Task<LeaseAgreementReadDto?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        var agreement = await _db.LeaseAgreements
            .AsNoTracking()
            .Select(WithoutContentProjection())
            .FirstOrDefaultAsync(a => a.Id == id, cancellationToken);

        return agreement is null ? null : Map(agreement);
    }

    public async Task<PagedResult<LeaseAgreementReadDto>> GetForTenantAsync(
        int tenantId,
        PagedQuery paging,
        string? status,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var query = _db.LeaseAgreements
            .AsNoTracking()
            .Where(a => a.TenantId == tenantId);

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
        int tenantId,
        int id,
        CancellationToken cancellationToken = default)
    {
        var agreement = await _db.LeaseAgreements
            .AsNoTracking()
            .Select(WithoutContentProjection())
            .FirstOrDefaultAsync(a => a.Id == id && a.TenantId == tenantId, cancellationToken);

        return agreement is null ? null : Map(agreement);
    }

    /// <summary>
    /// Entity projection excluding the PDF <c>Content</c> blob, for metadata
    /// reads (lists/details). PDF bytes are fetched only by the dedicated PDF
    /// endpoints.
    /// </summary>
    private static Expression<Func<LeaseAgreement, LeaseAgreement>> WithoutContentProjection() =>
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

    private static LeaseAgreementStatus? ParseStatus(string? status)
    {
        if (string.IsNullOrWhiteSpace(status))
            return null;

        return Enum.TryParse<LeaseAgreementStatus>(status, ignoreCase: true, out var parsed)
            ? parsed
            : throw new ArgumentException($"Invalid status '{status}'.", nameof(status));
    }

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
