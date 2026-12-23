using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Invoices;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class RentInvoiceQueries : IRentInvoiceQueries
{
    private readonly AppDbContext _db;
    private readonly TimeProvider _timeProvider;

    public RentInvoiceQueries(AppDbContext db, TimeProvider timeProvider)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public async Task<PagedResult<RentInvoiceReadDto>> GetPagedAsync(
        PagedQuery paging,
        RentInvoiceFilter? filter = null,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var today = DateOnly.FromDateTime(_timeProvider.GetUtcNow().UtcDateTime);
        var query = _db.RentInvoices.AsNoTracking();

        if (filter is not null)
        {
            if (filter.LeaseId.HasValue)
                query = query.Where(ri => ri.LeaseId == filter.LeaseId.Value);
            if (filter.PropertyId.HasValue)
                query = query.Where(ri => ri.Lease != null && ri.Lease.Unit != null && ri.Lease.Unit.PropertyId == filter.PropertyId.Value);
            if (filter.TenantId.HasValue)
                query = query.Where(ri => ri.Lease != null && ri.Lease.LeaseTenants.Any(lt => lt.TenantId == filter.TenantId.Value));
            if (filter.Status.HasValue)
                query = query.Where(ri => ri.Status == filter.Status.Value);
            if (filter.Type.HasValue)
                query = query.Where(ri => ri.Type == filter.Type.Value);
            if (filter.OverdueOnly == true)
                query = query.Where(ri => ri.Status != InvoiceStatus.Void && ri.Status != InvoiceStatus.Paid && ri.DueDate < today);
            if (filter.OpenOnly == true)
                query = query.Where(ri => ri.Status == InvoiceStatus.Open || ri.Status == InvoiceStatus.PartiallyPaid);
        }

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(ri =>
                (ri.Description != null && ri.Description.Contains(search)) ||
                (ri.Lease != null && ri.Lease.Unit != null && ri.Lease.Unit.UnitNumber.Contains(search)) ||
                (ri.Lease != null && ri.Lease.LeaseTenants.Any(lt =>
                    lt.Tenant != null && (lt.Tenant.FirstName.Contains(search) || lt.Tenant.LastName.Contains(search)))));
        }

        var total = await query.CountAsync(cancellationToken);
        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

        query = paging.SortBy switch
        {
            null => descending
                ? query.OrderByDescending(ri => ri.DueDate).ThenByDescending(ri => ri.Id)
                : query.OrderBy(ri => ri.DueDate).ThenBy(ri => ri.Id),
            "amount" => descending
                ? query.OrderByDescending(ri => ri.Amount).ThenByDescending(ri => ri.Id)
                : query.OrderBy(ri => ri.Amount).ThenBy(ri => ri.Id),
            "dueDate" => descending
                ? query.OrderByDescending(ri => ri.DueDate).ThenByDescending(ri => ri.Id)
                : query.OrderBy(ri => ri.DueDate).ThenBy(ri => ri.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(ToReadDto(today))
            .ToListAsync(cancellationToken);

        return new PagedResult<RentInvoiceReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public Task<RentInvoiceReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var today = DateOnly.FromDateTime(_timeProvider.GetUtcNow().UtcDateTime);
        return _db.RentInvoices
            .AsNoTracking()
            .Where(ri => ri.Id == id)
            .Select(ToReadDto(today))
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<LeaseLedgerBalanceDto> GetLeaseBalanceAsync(int leaseId, CancellationToken cancellationToken = default)
    {
        var today = DateOnly.FromDateTime(_timeProvider.GetUtcNow().UtcDateTime);

        var invoices = await _db.RentInvoices
            .AsNoTracking()
            .Where(ri => ri.LeaseId == leaseId && ri.Status != InvoiceStatus.Void)
            .Select(ri => new
            {
                ri.Amount,
                ri.DueDate,
                Paid = ri.Allocations.Sum(a => (decimal?)a.Amount) ?? 0m
            })
            .ToListAsync(cancellationToken);

        var paymentAmounts = await _db.Payments
            .AsNoTracking()
            .Where(p => p.LeaseId == leaseId)
            .Select(p => p.Amount)
            .ToListAsync(cancellationToken);

        var totalCharged = invoices.Sum(i => i.Amount);
        var totalPaid = paymentAmounts.Sum();
        var totalAllocated = invoices.Sum(i => i.Paid);
        var balanceDue = invoices.Sum(i => Math.Max(0m, i.Amount - i.Paid));
        var overdueBalance = invoices
            .Where(i => i.DueDate < today)
            .Sum(i => Math.Max(0m, i.Amount - i.Paid));
        var creditBalance = Math.Max(0m, totalPaid - totalAllocated);

        return new LeaseLedgerBalanceDto
        {
            LeaseId = leaseId,
            TotalCharged = totalCharged,
            TotalPaid = totalPaid,
            BalanceDue = balanceDue,
            OverdueBalance = overdueBalance,
            CreditBalance = creditBalance
        };
    }

    private static Expression<Func<RentInvoice, RentInvoiceReadDto>> ToReadDto(DateOnly today)
        => ri => new RentInvoiceReadDto
        {
            Id = ri.Id,
            LeaseId = ri.LeaseId,
            PropertyId = ri.Lease != null && ri.Lease.Unit != null ? ri.Lease.Unit.PropertyId : null,
            PropertyName = ri.Lease != null && ri.Lease.Unit != null && ri.Lease.Unit.Property != null
                ? ri.Lease.Unit.Property.Name
                : null,
            UnitNumber = ri.Lease != null && ri.Lease.Unit != null ? ri.Lease.Unit.UnitNumber : null,
            TenantName = ri.Lease != null
                ? ri.Lease.LeaseTenants
                    .OrderBy(lt => lt.Role)
                    .ThenBy(lt => lt.TenantId)
                    .Select(lt => lt.Tenant != null ? (lt.Tenant.FirstName + " " + lt.Tenant.LastName).Trim() : null)
                    .FirstOrDefault()
                : null,
            Type = ri.Type,
            BillingPeriodStart = ri.BillingPeriodStart,
            BillingPeriodEnd = ri.BillingPeriodEnd,
            DueDate = ri.DueDate,
            Amount = ri.Amount,
            AmountPaid = ri.Allocations.Sum(a => (decimal?)a.Amount) ?? 0m,
            BalanceDue = ri.Status == InvoiceStatus.Void
                ? 0m
                : Math.Max(0m, ri.Amount - (ri.Allocations.Sum(a => (decimal?)a.Amount) ?? 0m)),
            Status = ri.Status,
            IsOverdue = ri.Status != InvoiceStatus.Void && ri.Status != InvoiceStatus.Paid && ri.DueDate < today,
            Description = ri.Description,
            CreatedAtUtc = ri.CreatedAtUtc,
            VoidedAtUtc = ri.VoidedAtUtc,
            ConcurrencyStamp = ri.ConcurrencyStamp
        };
}
