using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class LeaseQueries : ILeaseQueries
{
    private readonly AppDbContext _db;
    private readonly TimeProvider _timeProvider;

    public LeaseQueries(AppDbContext db, TimeProvider timeProvider)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public async Task<PagedResult<LeaseReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? unitId,
        int? tenantId,
        bool? active,
        int? propertyId = null,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var query = _db.Leases.AsNoTracking();

        if (propertyId.HasValue) query = query.Where(l => l.Unit != null && l.Unit.PropertyId == propertyId.Value);
        if (unitId.HasValue) query = query.Where(l => l.UnitId == unitId.Value);
        if (tenantId.HasValue) query = query.Where(l => l.LeaseTenants.Any(lt => lt.TenantId == tenantId.Value));

        if (active.HasValue)
        {
            query = active.Value
                ? query.Where(l => l.IsActive && l.StartDateUtc <= now && now < l.EndDateUtc)
                : query.Where(l => !l.IsActive || l.StartDateUtc > now || now >= l.EndDateUtc);
        }

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(l =>
                l.LeaseTenants.Any(lt =>
                    lt.Tenant!.FirstName.Contains(search) ||
                    lt.Tenant!.LastName.Contains(search) ||
                    lt.Tenant!.Email.Contains(search)) ||
                l.Unit!.UnitNumber.Contains(search));
        }

        var total = await query.CountAsync(cancellationToken);
        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

        query = paging.SortBy switch
        {
            null => descending
                ? query.OrderByDescending(l => l.CreatedAtUtc).ThenByDescending(l => l.Id)
                : query.OrderBy(l => l.CreatedAtUtc).ThenBy(l => l.Id),
            "startDateUtc" => descending
                ? query.OrderByDescending(l => l.StartDateUtc).ThenByDescending(l => l.Id)
                : query.OrderBy(l => l.StartDateUtc).ThenBy(l => l.Id),
            "endDateUtc" => descending
                ? query.OrderByDescending(l => l.EndDateUtc).ThenByDescending(l => l.Id)
                : query.OrderBy(l => l.EndDateUtc).ThenBy(l => l.Id),
            "monthlyRent" => descending
                ? query.OrderByDescending(l => l.MonthlyRent).ThenByDescending(l => l.Id)
                : query.OrderBy(l => l.MonthlyRent).ThenBy(l => l.Id),
            "createdAtUtc" => descending
                ? query.OrderByDescending(l => l.CreatedAtUtc).ThenByDescending(l => l.Id)
                : query.OrderBy(l => l.CreatedAtUtc).ThenBy(l => l.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(ToReadDto(now))
            .ToListAsync(cancellationToken);

        return new PagedResult<LeaseReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public Task<LeaseReadDto?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        return _db.Leases
            .AsNoTracking()
            .Where(l => l.Id == id)
            .Select(ToReadDto(now))
            .FirstOrDefaultAsync(cancellationToken);
    }

    private static Expression<Func<Lease, LeaseReadDto>> ToReadDto(DateTime now)
        => l => new LeaseReadDto
        {
            Id = l.Id,
            UnitId = l.UnitId,
            TenantId = l.LeaseTenants
                .OrderBy(lt => lt.Role)
                .ThenBy(lt => lt.TenantId)
                .Select(lt => lt.TenantId)
                .FirstOrDefault(),
            PropertyId = l.Unit != null ? l.Unit.PropertyId : null,
            PropertyName = l.Unit != null && l.Unit.Property != null ? l.Unit.Property.Name : null,
            UnitNumber = l.Unit != null ? l.Unit.UnitNumber : null,
            TenantName = l.LeaseTenants
                .OrderBy(lt => lt.Role)
                .ThenBy(lt => lt.TenantId)
                .Select(lt => lt.Tenant != null ? (lt.Tenant.FirstName + " " + lt.Tenant.LastName).Trim() : null)
                .FirstOrDefault(),
            TenantEmail = l.LeaseTenants
                .OrderBy(lt => lt.Role)
                .ThenBy(lt => lt.TenantId)
                .Select(lt => lt.Tenant != null ? lt.Tenant.Email : null)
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
                .ToList(),
            StartDateUtc = l.StartDateUtc,
            EndDateUtc = l.EndDateUtc,
            MonthlyRent = l.MonthlyRent,
            SecurityDeposit = l.SecurityDeposit,
            IsActive = l.IsActive && l.StartDateUtc <= now && l.EndDateUtc > now,
            StoredIsActive = l.IsActive,
            CreatedAtUtc = l.CreatedAtUtc,
            UpdatedAtUtc = l.UpdatedAtUtc,
            ConcurrencyStamp = l.ConcurrencyStamp
        };
}
