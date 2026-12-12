using backend.Domain.Entities;
using backend.Domain.Enums;
using backend.Dtos.Common;
using backend.Dtos.TenantPortal;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class TenantPortalService : ITenantPortalService
{
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogService _audit;

    public TenantPortalService(IUnitOfWork uow, IAuditLogService audit)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
    }

    public async Task<TenantPortalProfileDto> GetProfileAsync(int userId)
    {
        var (user, tenant) = await ResolveUserAndTenantAsync(userId);

        return new TenantPortalProfileDto
        {
            TenantId = tenant.Id,
            FirstName = tenant.FirstName,
            LastName = tenant.LastName,
            Email = tenant.Email,
            Phone = tenant.Phone,
            AccountEmail = user.Email,
            Username = user.Username
        };
    }

    public async Task<TenantPortalProfileDto> UpdateProfileAsync(
        int userId,
        TenantPortalProfileUpdateDto dto,
        string actor)
    {
        var user = await ResolveUserAsync(userId);
        var tenant = await ResolveTenantAsync(userId);

        tenant.Phone = string.IsNullOrWhiteSpace(dto.Phone) ? null : dto.Phone.Trim();
        tenant.UpdatedAt = DateTime.UtcNow;
        _uow.GetRepository<Tenant>().Update(tenant);
        await _uow.SaveChangesAsync();

        await _audit.WriteAsync(
            actor,
            "Updated",
            nameof(Tenant),
            tenant.Id,
            "Tenant updated contact details.");

        return new TenantPortalProfileDto
        {
            TenantId = tenant.Id,
            FirstName = tenant.FirstName,
            LastName = tenant.LastName,
            Email = tenant.Email,
            Phone = tenant.Phone,
            AccountEmail = user.Email,
            Username = user.Username
        };
    }

    public async Task<IReadOnlyList<TenantPortalLeaseDto>> GetLeasesAsync(int userId)
    {
        var tenant = await ResolveTenantAsync(userId);
        var now = DateTime.UtcNow;

        return await _uow.GetRepository<Lease>().Query()
            .AsNoTracking()
            .Where(l => l.TenantId == tenant.Id)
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
            .ToListAsync();
    }

    public async Task<PagedResult<TenantPortalPaymentDto>> GetPaymentsAsync(int userId, PagedQuery paging)
    {
        var tenant = await ResolveTenantAsync(userId);
        paging.Normalize();

        var query = _uow.GetRepository<Payment>().Query()
            .AsNoTracking()
            .Where(p => p.Lease!.TenantId == tenant.Id);

        var total = await query.CountAsync();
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
            .ToListAsync();

        return new PagedResult<TenantPortalPaymentDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public async Task<IReadOnlyList<TenantPortalRentSummaryDto>> GetRentSummaryAsync(int userId)
    {
        var tenant = await ResolveTenantAsync(userId);
        var asOf = DateTime.UtcNow;
        // Project only the fields the accrual needs instead of materializing
        // tracked Lease/Unit entities.
        var leases = await _uow.GetRepository<Lease>().Query()
            .AsNoTracking()
            .Where(l => l.TenantId == tenant.Id)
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
            .ToListAsync();

        var leaseIds = leases.Select(l => l.Id).ToList();
        var payments = await _uow.GetRepository<Payment>().Query()
            .AsNoTracking()
            .Where(p => leaseIds.Contains(p.LeaseId))
            .Select(p => new
            {
                p.LeaseId,
                p.Id,
                p.PaidOnUtc,
                p.Amount
            })
            .ToListAsync();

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
                asOf);

            summaries.Add(new TenantPortalRentSummaryDto
            {
                LeaseId = lease.Id,
                UnitNumber = lease.UnitNumber,
                MonthlyRent = lease.MonthlyRent,
                AsOfUtc = asOf,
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

    public async Task<PagedResult<TenantPortalMaintenanceDto>> GetMaintenanceAsync(int userId, PagedQuery paging)
    {
        var tenant = await ResolveTenantAsync(userId);
        paging.Normalize();

        var query = _uow.GetRepository<MaintenanceRequest>().Query()
            .AsNoTracking()
            .Where(m => m.TenantId == tenant.Id);

        var total = await query.CountAsync();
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
            .ToListAsync();

        return new PagedResult<TenantPortalMaintenanceDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public async Task<TenantPortalMaintenanceDto> CreateMaintenanceAsync(
        int userId,
        TenantMaintenanceCreateDto dto,
        string actor)
    {
        var tenant = await ResolveTenantAsync(userId);
        var now = DateTime.UtcNow;

        var hasActiveLease = await _uow.GetRepository<Lease>().Query()
            .AnyAsync(l =>
                l.TenantId == tenant.Id &&
                l.UnitId == dto.UnitId &&
                l.IsActive &&
                l.StartDateUtc <= now &&
                l.EndDateUtc > now);

        if (!hasActiveLease)
            throw new ArgumentException(
                "You can only submit requests for a unit on one of your active leases.");

        var unit = await _uow.GetRepository<Unit>().Query()
            .Include(u => u.Property)
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == dto.UnitId)
            ?? throw new ArgumentException("Unit does not exist.");

        await using var transaction = await _uow.BeginTransactionAsync();

        var entity = new MaintenanceRequest
        {
            PropertyId = unit.PropertyId,
            UnitId = unit.Id,
            TenantId = tenant.Id,
            Title = dto.Title.Trim(),
            Description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim(),
            Priority = MaintenancePriority.Medium,
            Status = MaintenanceStatus.Open
        };

        await _uow.GetRepository<MaintenanceRequest>().AddAsync(entity);
        await _uow.SaveChangesAsync();

        await _audit.WriteAsync(
            actor,
            "Created",
            nameof(MaintenanceRequest),
            entity.Id,
            entity.Title);

        if (transaction is not null)
            await transaction.CommitAsync();

        return new TenantPortalMaintenanceDto
        {
            Id = entity.Id,
            PropertyId = entity.PropertyId,
            PropertyName = unit.Property?.Name ?? string.Empty,
            UnitId = entity.UnitId,
            UnitNumber = unit.UnitNumber,
            Title = entity.Title,
            Description = entity.Description,
            Priority = entity.Priority,
            Status = entity.Status,
            CreatedAtUtc = entity.CreatedAtUtc,
            UpdatedAtUtc = entity.UpdatedAtUtc
        };
    }

    private async Task<User> ResolveUserAsync(int userId)
    {
        var user = await _uow.GetRepository<User>().GetByIdAsync(userId)
            ?? throw new UnauthorizedAccessException();
        if (user.Role != RoleType.Tenant)
            throw new UnauthorizedAccessException();
        return user;
    }

    private async Task<Tenant> ResolveTenantAsync(int userId)
        => (await ResolveUserAndTenantAsync(userId)).Tenant;

    private async Task<(User User, Tenant Tenant)> ResolveUserAndTenantAsync(int userId)
    {
        var user = await ResolveUserAsync(userId);

        var tenant = await _uow.GetRepository<Tenant>().Query()
            .FirstOrDefaultAsync(t => t.UserId == userId)
            ?? throw new UnauthorizedAccessException();

        return (user, tenant);
    }
}
