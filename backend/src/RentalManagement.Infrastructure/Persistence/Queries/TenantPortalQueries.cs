using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Common;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Dtos.TenantPortal;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Enums;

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
            .Where(l => l.LeaseTenants.Any(lt => lt.TenantId == tenantId))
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
                IsActive = l.IsActive && l.StartDateUtc <= now && l.EndDateUtc > now,
                Role = l.LeaseTenants
                    .Where(lt => lt.TenantId == tenantId)
                    .Select(lt => lt.Role)
                    .FirstOrDefault(),
                Tenants = l.LeaseTenants
                    .OrderBy(lt => lt.Role)
                    .ThenBy(lt => lt.TenantId)
                    .Select(lt => new LeaseTenantDto
                    {
                        TenantId = lt.TenantId,
                        TenantName = lt.Tenant != null ? (lt.Tenant.FirstName + " " + lt.Tenant.LastName).Trim() : null,
                        TenantEmail = lt.Tenant != null ? lt.Tenant.Email : null,
                        Role = lt.Role
                    })
                    .ToList()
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
            .Where(p => p.Lease!.LeaseTenants.Any(lt => lt.TenantId == tenantId));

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
            .Where(l => l.LeaseTenants.Any(lt => lt.TenantId == tenantId))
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
        var persistedInvoices = await _db.RentInvoices
            .AsNoTracking()
            .Where(ri => leaseIds.Contains(ri.LeaseId))
            .OrderBy(ri => ri.DueDate)
            .ThenBy(ri => ri.Id)
            .Select(ri => new
            {
                ri.Id,
                ri.LeaseId,
                ri.Status,
                ri.Type,
                ri.Description,
                ri.BillingPeriodStart,
                ri.DueDate,
                ri.Amount,
                Paid = ri.Allocations.Sum(a => (decimal?)a.Amount) ?? 0m
            })
            .ToListAsync(cancellationToken);

        var invoicesByLease = persistedInvoices
            .GroupBy(ri => ri.LeaseId)
            .ToDictionary(g => g.Key, g => g.ToList());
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
            var leasePayments = paymentsByLease.GetValueOrDefault(lease.Id) ?? [];
            if (invoicesByLease.TryGetValue(lease.Id, out var allLeaseInvoices) && allLeaseInvoices.Count > 0)
            {
                var leaseInvoices = allLeaseInvoices.Where(i => i.Status != InvoiceStatus.Void).ToList();
                var totalCharged = leaseInvoices.Sum(i => i.Amount);
                var totalAllocated = leaseInvoices.Sum(i => i.Paid);
                var totalPaid = leasePayments.Sum(p => p.Amount);
                var balanceDue = leaseInvoices.Sum(i => Math.Max(0m, i.Amount - i.Paid));

                summaries.Add(new TenantPortalRentSummaryDto
                {
                    LeaseId = lease.Id,
                    UnitNumber = lease.UnitNumber,
                    MonthlyRent = lease.MonthlyRent,
                    AsOfUtc = asOfUtc,
                    TotalCharged = totalCharged,
                    TotalPaid = totalPaid,
                    BalanceDue = balanceDue,
                    CreditBalance = Math.Max(0m, totalPaid - totalAllocated),
                    IsComplete = true,
                    Charges = leaseInvoices.Select(i => new TenantPortalRentChargeDto
                    {
                        InvoiceId = i.Id,
                        Type = i.Type,
                        Description = i.Description,
                        PeriodStartUtc = i.BillingPeriodStart.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc),
                        DueDateUtc = i.DueDate.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc),
                        Amount = i.Amount,
                        Paid = i.Paid,
                        Remaining = Math.Max(0m, i.Amount - i.Paid)
                    }).ToList()
                });
                continue;
            }

            // A lease that was terminated early stops accruing rent at the
            // termination time even though its scheduled end date is later.
            var result = RentAccrualCalculator.Calculate(
                lease.StartDateUtc,
                lease.EndDateUtc,
                lease.MonthlyRent,
                leasePayments,
                asOfUtc,
                lease.TerminatedAtUtc);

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
