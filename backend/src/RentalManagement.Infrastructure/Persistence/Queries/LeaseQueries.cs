using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Persistence;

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
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var query = _db.Leases.AsNoTracking();

        if (unitId.HasValue) query = query.Where(l => l.UnitId == unitId.Value);
        if (tenantId.HasValue) query = query.Where(l => l.TenantId == tenantId.Value);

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
                l.Tenant!.FirstName.Contains(search) ||
                l.Tenant!.LastName.Contains(search) ||
                l.Tenant!.Email.Contains(search) ||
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
            .Select(l => new LeaseReadDto
            {
                Id = l.Id,
                UnitId = l.UnitId,
                TenantId = l.TenantId,
                PropertyId = l.Unit != null ? l.Unit.PropertyId : null,
                PropertyName = l.Unit != null && l.Unit.Property != null ? l.Unit.Property.Name : null,
                UnitNumber = l.Unit != null ? l.Unit.UnitNumber : null,
                TenantName = l.Tenant != null ? (l.Tenant.FirstName + " " + l.Tenant.LastName).Trim() : null,
                TenantEmail = l.Tenant != null ? l.Tenant.Email : null,
                StartDateUtc = l.StartDateUtc,
                EndDateUtc = l.EndDateUtc,
                MonthlyRent = l.MonthlyRent,
                SecurityDeposit = l.SecurityDeposit,
                IsActive = l.IsActive && l.StartDateUtc <= now && l.EndDateUtc > now,
                StoredIsActive = l.IsActive,
                CreatedAtUtc = l.CreatedAtUtc,
                UpdatedAtUtc = l.UpdatedAtUtc
            })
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
            .Select(l => new LeaseReadDto
            {
                Id = l.Id,
                UnitId = l.UnitId,
                TenantId = l.TenantId,
                PropertyId = l.Unit != null ? l.Unit.PropertyId : null,
                PropertyName = l.Unit != null && l.Unit.Property != null ? l.Unit.Property.Name : null,
                UnitNumber = l.Unit != null ? l.Unit.UnitNumber : null,
                TenantName = l.Tenant != null ? (l.Tenant.FirstName + " " + l.Tenant.LastName).Trim() : null,
                TenantEmail = l.Tenant != null ? l.Tenant.Email : null,
                StartDateUtc = l.StartDateUtc,
                EndDateUtc = l.EndDateUtc,
                MonthlyRent = l.MonthlyRent,
                SecurityDeposit = l.SecurityDeposit,
                IsActive = l.IsActive && l.StartDateUtc <= now && l.EndDateUtc > now,
                StoredIsActive = l.IsActive,
                CreatedAtUtc = l.CreatedAtUtc,
                UpdatedAtUtc = l.UpdatedAtUtc
            })
            .FirstOrDefaultAsync(cancellationToken);
    }
}
