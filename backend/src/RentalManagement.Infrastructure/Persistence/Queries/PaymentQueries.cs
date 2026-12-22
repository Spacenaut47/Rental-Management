using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Common;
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
        PaymentFilter? filter = null,
        CancellationToken cancellationToken = default)
    {
        var query = ApplyFilters(_db.Payments.AsNoTracking(), filter);

        return ToPagedResultAsync(query, paging, cancellationToken);
    }

    public async Task<PaymentSummaryDto> GetSummaryAsync(
        PaymentFilter? filter = null,
        CancellationToken cancellationToken = default)
    {
        var f = filter ?? new PaymentFilter();
        var filteredPayments = ApplyFilters(_db.Payments.AsNoTracking(), f);

        var amounts = await filteredPayments
            .Select(p => p.Amount)
            .ToListAsync(cancellationToken);

        var collected = amounts.Sum();
        var paymentCount = amounts.Count;

        var nowUtc = DateTime.UtcNow;
        var asOfUtc = f.ToUtc ?? nowUtc;

        var activeLeasesQuery = _db.Leases
            .AsNoTracking()
            .Where(l => l.IsActive && l.StartDateUtc <= asOfUtc && l.EndDateUtc > asOfUtc);

        if (f.PropertyId.HasValue)
            activeLeasesQuery = activeLeasesQuery.Where(l => l.Unit != null && l.Unit.PropertyId == f.PropertyId.Value);
        if (f.LeaseId.HasValue)
            activeLeasesQuery = activeLeasesQuery.Where(l => l.Id == f.LeaseId.Value);
        if (f.TenantId.HasValue)
            activeLeasesQuery = activeLeasesQuery.Where(l => l.TenantId == f.TenantId.Value);

        var activeLeases = await activeLeasesQuery
            .Select(l => new { l.Id, l.StartDateUtc, l.EndDateUtc, l.MonthlyRent })
            .ToListAsync(cancellationToken);

        var pending = 0m;
        var overdue = 0m;

        if (activeLeases.Count > 0)
        {
            var leaseIds = activeLeases.Select(l => l.Id).ToList();
            var paymentsUpToAsOf = await _db.Payments
                .AsNoTracking()
                .Where(p => leaseIds.Contains(p.LeaseId) && p.PaidOnUtc <= asOfUtc)
                .Select(p => new { p.LeaseId, p.Id, p.PaidOnUtc, p.Amount })
                .ToListAsync(cancellationToken);

            var paymentsByLease = paymentsUpToAsOf
                .GroupBy(p => p.LeaseId)
                .ToDictionary(
                    g => g.Key,
                    g => g.Select(x => new RentPaymentInput
                    {
                        Id = x.Id,
                        PaidOnUtc = x.PaidOnUtc,
                        Amount = x.Amount
                    }).ToList());

            foreach (var lease in activeLeases)
            {
                var leasePayments = paymentsByLease.GetValueOrDefault(lease.Id) ?? new List<RentPaymentInput>();
                var accrual = RentAccrualCalculator.Calculate(
                    lease.StartDateUtc,
                    lease.EndDateUtc,
                    lease.MonthlyRent,
                    leasePayments,
                    asOfUtc);
                if (!accrual.IsComplete) continue;

                foreach (var charge in accrual.Charges)
                {
                    if (charge.Remaining <= 0) continue;
                    if (charge.DueDateUtc.AddDays(5) < asOfUtc.Date)
                        overdue += charge.Remaining;
                    else
                        pending += charge.Remaining;
                }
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
        PaymentFilter? filter)
    {
        if (filter is null) return query;
        if (filter.PropertyId.HasValue)
            query = query.Where(p => p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.PropertyId == filter.PropertyId.Value);
        if (filter.LeaseId.HasValue)
            query = query.Where(p => p.LeaseId == filter.LeaseId.Value);
        if (filter.TenantId.HasValue)
            query = query.Where(p => p.Lease != null && p.Lease.TenantId == filter.TenantId.Value);
        if (filter.Method.HasValue)
            query = query.Where(p => p.Method == filter.Method.Value);
        if (filter.FromUtc.HasValue)
            query = query.Where(p => p.PaidOnUtc >= filter.FromUtc.Value);
        if (filter.ToUtc.HasValue)
            query = query.Where(p => p.PaidOnUtc <= filter.ToUtc.Value);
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
