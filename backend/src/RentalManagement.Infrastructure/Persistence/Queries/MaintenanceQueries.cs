using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Persistence;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class MaintenanceQueries : IMaintenanceQueries
{
    private readonly AppDbContext _db;

    public MaintenanceQueries(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public async Task<PagedResult<MaintenanceReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? propertyId,
        int? unitId,
        int? tenantId,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var query = _db.MaintenanceRequests.AsNoTracking();

        if (propertyId.HasValue) query = query.Where(m => m.PropertyId == propertyId.Value);
        if (unitId.HasValue) query = query.Where(m => m.UnitId == unitId.Value);
        if (tenantId.HasValue) query = query.Where(m => m.TenantId == tenantId.Value);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(m =>
                m.Title.Contains(search) ||
                m.Description != null && m.Description.Contains(search));
        }

        var total = await query.CountAsync(cancellationToken);
        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

        query = paging.SortBy switch
        {
            null => descending
                ? query.OrderByDescending(m => m.CreatedAtUtc).ThenByDescending(m => m.Id)
                : query.OrderBy(m => m.CreatedAtUtc).ThenBy(m => m.Id),
            "title" => descending
                ? query.OrderByDescending(m => m.Title).ThenByDescending(m => m.Id)
                : query.OrderBy(m => m.Title).ThenBy(m => m.Id),
            "priority" => descending
                ? query.OrderByDescending(m => m.Priority).ThenByDescending(m => m.Id)
                : query.OrderBy(m => m.Priority).ThenBy(m => m.Id),
            "status" => descending
                ? query.OrderByDescending(m => m.Status).ThenByDescending(m => m.Id)
                : query.OrderBy(m => m.Status).ThenBy(m => m.Id),
            "createdAtUtc" => descending
                ? query.OrderByDescending(m => m.CreatedAtUtc).ThenByDescending(m => m.Id)
                : query.OrderBy(m => m.CreatedAtUtc).ThenBy(m => m.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(m => new MaintenanceReadDto
            {
                Id = m.Id,
                PropertyId = m.PropertyId,
                UnitId = m.UnitId,
                TenantId = m.TenantId,
                PropertyName = m.Property != null ? m.Property.Name : null,
                UnitNumber = m.Unit != null ? m.Unit.UnitNumber : null,
                TenantName = m.Tenant != null ? (m.Tenant.FirstName + " " + m.Tenant.LastName).Trim() : null,
                TenantEmail = m.Tenant != null ? m.Tenant.Email : null,
                Title = m.Title,
                Description = m.Description,
                Priority = m.Priority,
                Status = m.Status,
                CreatedAtUtc = m.CreatedAtUtc,
                UpdatedAtUtc = m.UpdatedAtUtc
            })
            .ToListAsync(cancellationToken);

        return new PagedResult<MaintenanceReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public Task<MaintenanceReadDto?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests
            .AsNoTracking()
            .Where(m => m.Id == id)
            .Select(m => new MaintenanceReadDto
            {
                Id = m.Id,
                PropertyId = m.PropertyId,
                UnitId = m.UnitId,
                TenantId = m.TenantId,
                PropertyName = m.Property != null ? m.Property.Name : null,
                UnitNumber = m.Unit != null ? m.Unit.UnitNumber : null,
                TenantName = m.Tenant != null ? (m.Tenant.FirstName + " " + m.Tenant.LastName).Trim() : null,
                TenantEmail = m.Tenant != null ? m.Tenant.Email : null,
                Title = m.Title,
                Description = m.Description,
                Priority = m.Priority,
                Status = m.Status,
                CreatedAtUtc = m.CreatedAtUtc,
                UpdatedAtUtc = m.UpdatedAtUtc
            })
            .FirstOrDefaultAsync(cancellationToken);
}
