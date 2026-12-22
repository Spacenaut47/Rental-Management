using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class PaymentQueries : IPaymentQueries
{
    private readonly AppDbContext _db;

    public PaymentQueries(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public async Task<PagedResult<PaymentReadDto>> GetForLeaseAsync(
        PagedQuery paging,
        int leaseId,
        CancellationToken cancellationToken = default)
    {
        if (!await _db.Leases.AnyAsync(l => l.Id == leaseId, cancellationToken))
            throw new KeyNotFoundException($"Lease {leaseId} does not exist.");

        var query = _db.Payments
            .AsNoTracking()
            .Where(p => p.LeaseId == leaseId);

        return await ToPagedResultAsync(query, paging, cancellationToken);
    }

    public Task<PagedResult<PaymentReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? propertyId = null,
        int? leaseId = null,
        int? tenantId = null,
        PaymentMethod? method = null,
        DateTime? fromUtc = null,
        DateTime? toUtc = null,
        CancellationToken cancellationToken = default)
    {
        var query = ApplyFilters(
            _db.Payments.AsNoTracking(),
            propertyId,
            leaseId,
            tenantId,
            method,
            fromUtc,
            toUtc);

        return ToPagedResultAsync(query, paging, cancellationToken);
    }

    public async Task<PaymentSummaryDto> GetSummaryAsync(
        int? propertyId = null,
        int? leaseId = null,
        int? tenantId = null,
        PaymentMethod? method = null,
        DateTime? fromUtc = null,
        DateTime? toUtc = null,
        CancellationToken cancellationToken = default)
    {
        var filteredPayments = ApplyFilters(
            _db.Payments.AsNoTracking(),
            propertyId,
            leaseId,
            tenantId,
            method,
            fromUtc,
            toUtc);

        var amounts = await filteredPayments
            .Select(p => p.Amount)
            .ToListAsync(cancellationToken);

        var collected = amounts.Sum();
        var paymentCount = amounts.Count;

        var nowUtc = DateTime.UtcNow;
        var windowStart = fromUtc ?? new DateTime(nowUtc.Year, nowUtc.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var windowEnd = toUtc ?? nowUtc;

        var activeLeasesQuery = _db.Leases
            .AsNoTracking()
            .Where(l => l.IsActive && l.StartDateUtc <= nowUtc && l.EndDateUtc > nowUtc);

        if (propertyId.HasValue)
            activeLeasesQuery = activeLeasesQuery.Where(l => l.Unit != null && l.Unit.PropertyId == propertyId.Value);
        if (leaseId.HasValue)
            activeLeasesQuery = activeLeasesQuery.Where(l => l.Id == leaseId.Value);
        if (tenantId.HasValue)
            activeLeasesQuery = activeLeasesQuery.Where(l => l.TenantId == tenantId.Value);

        var activeLeases = await activeLeasesQuery
            .Select(l => new { l.Id, l.MonthlyRent })
            .ToListAsync(cancellationToken);

        var pending = 0m;
        var overdue = 0m;

        if (activeLeases.Count > 0)
        {
            var leaseIds = activeLeases.Select(l => l.Id).ToList();
            var windowPayments = await _db.Payments
                .AsNoTracking()
                .Where(p => leaseIds.Contains(p.LeaseId) && p.PaidOnUtc >= windowStart && p.PaidOnUtc <= windowEnd)
                .Select(p => new { p.LeaseId, p.Amount })
                .ToListAsync(cancellationToken);

            var paidByLease = windowPayments
                .GroupBy(p => p.LeaseId)
                .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));

            var isPastGracePeriod = nowUtc.Day > 5;
            foreach (var lease in activeLeases)
            {
                var paid = paidByLease.GetValueOrDefault(lease.Id, 0m);
                var outstanding = Math.Max(0m, lease.MonthlyRent - paid);
                if (isPastGracePeriod)
                    overdue += outstanding;
                else
                    pending += outstanding;
            }
        }

        return new PaymentSummaryDto
        {
            Collected = collected,
            Pending = pending,
            Overdue = overdue,
            PaymentCount = paymentCount
        };
    }

    private static IQueryable<Payment> ApplyFilters(
        IQueryable<Payment> query,
        int? propertyId,
        int? leaseId,
        int? tenantId,
        PaymentMethod? method,
        DateTime? fromUtc,
        DateTime? toUtc)
    {
        if (propertyId.HasValue)
            query = query.Where(p => p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.PropertyId == propertyId.Value);
        if (leaseId.HasValue)
            query = query.Where(p => p.LeaseId == leaseId.Value);
        if (tenantId.HasValue)
            query = query.Where(p => p.Lease != null && p.Lease.TenantId == tenantId.Value);
        if (method.HasValue)
            query = query.Where(p => p.Method == method.Value);
        if (fromUtc.HasValue)
            query = query.Where(p => p.PaidOnUtc >= fromUtc.Value);
        if (toUtc.HasValue)
            query = query.Where(p => p.PaidOnUtc <= toUtc.Value);
        return query;
    }

    private static async Task<PagedResult<PaymentReadDto>> ToPagedResultAsync(
        IQueryable<Payment> query,
        PagedQuery paging,
        CancellationToken cancellationToken)
    {
        paging.Normalize();

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(p =>
                (p.Reference != null && p.Reference.Contains(search)) ||
                (p.Notes != null && p.Notes.Contains(search)) ||
                (p.Lease != null && p.Lease.Tenant != null &&
                    (p.Lease.Tenant.FirstName.Contains(search) || p.Lease.Tenant.LastName.Contains(search))) ||
                (p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.UnitNumber.Contains(search)) ||
                (p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.Property != null &&
                    p.Lease.Unit.Property.Name.Contains(search)));
        }

        var total = await query.CountAsync(cancellationToken);
        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

        query = paging.SortBy switch
        {
            null => descending
                ? query.OrderByDescending(p => p.PaidOnUtc).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.PaidOnUtc).ThenBy(p => p.Id),
            "amount" => descending
                ? query.OrderByDescending(p => p.Amount).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.Amount).ThenBy(p => p.Id),
            "paidOnUtc" => descending
                ? query.OrderByDescending(p => p.PaidOnUtc).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.PaidOnUtc).ThenBy(p => p.Id),
            "id" => descending
                ? query.OrderByDescending(p => p.Id).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.Id).ThenBy(p => p.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(ToReadDto)
            .ToListAsync(cancellationToken);

        return new PagedResult<PaymentReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public Task<PaymentReadDto?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.Payments
            .AsNoTracking()
            .Where(p => p.Id == id)
            .Select(ToReadDto)
            .FirstOrDefaultAsync(cancellationToken);

    private static readonly Expression<Func<Payment, PaymentReadDto>> ToReadDto =
        p => new PaymentReadDto
        {
            Id = p.Id,
            LeaseId = p.LeaseId,
            PropertyId = p.Lease != null && p.Lease.Unit != null ? p.Lease.Unit.PropertyId : null,
            PropertyName = p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.Property != null
                ? p.Lease.Unit.Property.Name
                : null,
            UnitNumber = p.Lease != null && p.Lease.Unit != null ? p.Lease.Unit.UnitNumber : null,
            TenantName = p.Lease != null && p.Lease.Tenant != null
                ? (p.Lease.Tenant.FirstName + " " + p.Lease.Tenant.LastName).Trim()
                : null,
            TenantEmail = p.Lease != null && p.Lease.Tenant != null ? p.Lease.Tenant.Email : null,
            PaidOnUtc = p.PaidOnUtc,
            Amount = p.Amount,
            Method = p.Method,
            Reference = p.Reference,
            Notes = p.Notes
        };
}
