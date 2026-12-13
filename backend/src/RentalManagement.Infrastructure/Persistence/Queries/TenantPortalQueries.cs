using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Common;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.TenantPortal;
using RentalManagement.Application.Persistence;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class TenantPortalQueries : ITenantPortalQueries
{
    private readonly AppDbContext _db;

    public TenantPortalQueries(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public async Task<IReadOnlyList<TenantPortalLeaseDto>> GetLeasesAsync(
        int tenantId,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default)
    {
        var now = asOfUtc;
        return await _db.Leases
            .AsNoTracking()
            .Where(l => l.TenantId == tenantId)
            .OrderByDescending(l => l.StartDateUtc)
            .ThenByDescending(l => l.Id)
            .Select(l => new TenantPortalLeaseDto
            {
                Id = l.Id,
                UnitId = l.UnitId,
                UnitNumber = l.Unit!.UnitNumber,
                PropertyId = l.Unit!.PropertyId,
                PropertyName = l.Unit!.Property!.Name,
                StartDateUtc = l.StartDateUtc,
                EndDateUtc = l.EndDateUtc,
                MonthlyRent = l.MonthlyRent,
                SecurityDeposit = l.SecurityDeposit,
                IsActive = l.IsActive && l.StartDateUtc <= now && l.EndDateUtc > now
            })
            .ToListAsync(cancellationToken);
    }

    public async Task<PagedResult<TenantPortalPaymentDto>> GetPaymentsAsync(
        int tenantId,
        PagedQuery paging,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();

        var query = _db.Payments
            .AsNoTracking()
            .Where(p => p.Lease!.TenantId == tenantId);

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(p => p.PaidOnUtc)
            .ThenByDescending(p => p.Id)
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(p => new TenantPortalPaymentDto
            {
                Id = p.Id,
                LeaseId = p.LeaseId,
                UnitNumber = p.Lease!.Unit!.UnitNumber,
                PaidOnUtc = p.PaidOnUtc,
                Amount = p.Amount,
                Method = p.Method,
                Reference = p.Reference,
                Notes = p.Notes
            })
            .ToListAsync(cancellationToken);

        return new PagedResult<TenantPortalPaymentDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public async Task<IReadOnlyList<TenantPortalRentSummaryDto>> GetRentSummaryAsync(
        int tenantId,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default)
    {
        // Project only the fields the accrual needs instead of materializing
        // tracked Lease/Unit entities.
        var leases = await _db.Leases
            .AsNoTracking()
            .Where(l => l.TenantId == tenantId)
            .OrderByDescending(l => l.StartDateUtc)
            .ThenByDescending(l => l.Id)
            .Select(l => new
            {
                l.Id,
                l.StartDateUtc,
                l.EndDateUtc,
                l.MonthlyRent,
                l.TerminatedAtUtc,
                UnitNumber = l.Unit!.UnitNumber
            })
            .ToListAsync(cancellationToken);

        var leaseIds = leases.Select(l => l.Id).ToList();
        var payments = await _db.Payments
            .AsNoTracking()
            .Where(p => leaseIds.Contains(p.LeaseId))
            .Select(p => new
            {
                p.LeaseId,
                p.Id,
                p.PaidOnUtc,
                p.Amount
            })
            .ToListAsync(cancellationToken);

        var paymentsByLease = payments
            .GroupBy(p => p.LeaseId)
            .ToDictionary(
                group => group.Key,
                group => group
                    .Select(p => new RentPaymentInput
                    {
                        Id = p.Id,
                        PaidOnUtc = p.PaidOnUtc,
                        Amount = p.Amount
                    })
                    .ToList());

        var summaries = new List<TenantPortalRentSummaryDto>();
        foreach (var lease in leases)
        {
            // A lease that was terminated early stops accruing rent at the
            // termination time even though its scheduled end date is later.
            var accrualEndUtc =
                lease.TerminatedAtUtc is { } terminatedAtUtc && terminatedAtUtc < lease.EndDateUtc
                    ? terminatedAtUtc
                    : lease.EndDateUtc;

            var result = RentAccrualCalculator.Calculate(
                lease.StartDateUtc,
                accrualEndUtc,
                lease.MonthlyRent,
                paymentsByLease.GetValueOrDefault(lease.Id) ?? [],
                asOfUtc);

            summaries.Add(new TenantPortalRentSummaryDto
            {
                LeaseId = lease.Id,
                UnitNumber = lease.UnitNumber,
                MonthlyRent = lease.MonthlyRent,
                AsOfUtc = asOfUtc,
                TotalCharged = result.TotalCharged,
                TotalPaid = result.TotalPaid,
                BalanceDue = result.BalanceDue,
                CreditBalance = result.CreditBalance,
                IsComplete = result.IsComplete,
                IncompleteReason = result.IncompleteReason,
                Charges = result.Charges.Select(c => new TenantPortalRentChargeDto
                {
                    PeriodStartUtc = c.PeriodStartUtc,
                    DueDateUtc = c.DueDateUtc,
                    Amount = c.Amount,
                    Paid = c.Paid,
                    Remaining = c.Remaining
                }).ToList()
            });
        }

        return summaries;
    }

    public async Task<PagedResult<TenantPortalMaintenanceDto>> GetMaintenanceAsync(
        int tenantId,
        PagedQuery paging,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();

        var query = _db.MaintenanceRequests
            .AsNoTracking()
            .Where(m => m.TenantId == tenantId);

        var total = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(m => m.CreatedAtUtc)
            .ThenByDescending(m => m.Id)
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(m => new TenantPortalMaintenanceDto
            {
                Id = m.Id,
                PropertyId = m.PropertyId,
                PropertyName = m.Property!.Name,
                UnitId = m.UnitId,
                UnitNumber = m.Unit != null ? m.Unit.UnitNumber : null,
                Title = m.Title,
                Description = m.Description,
                Priority = m.Priority,
                Status = m.Status,
                CreatedAtUtc = m.CreatedAtUtc,
                UpdatedAtUtc = m.UpdatedAtUtc
            })
            .ToListAsync(cancellationToken);

        return new PagedResult<TenantPortalMaintenanceDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }
}
