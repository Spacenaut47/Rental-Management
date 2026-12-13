using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Tenants;
using RentalManagement.Application.Persistence;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class TenantQueries : ITenantQueries
{
    private readonly AppDbContext _db;

    public TenantQueries(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public async Task<PagedResult<TenantReadDto>> GetPagedAsync(
        PagedQuery paging,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var query = _db.Tenants.AsNoTracking();

        if (paging.Search is not null)
        {
            var search = paging.Search;
            var normalized = search.ToUpperInvariant();
            query = query.Where(t =>
                t.FirstName.Contains(search) ||
                t.LastName.Contains(search) ||
                t.NormalizedEmail.Contains(normalized));
        }

        var total = await query.CountAsync(cancellationToken);
        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

        query = paging.SortBy switch
        {
            null => descending
                ? query.OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Id)
                : query.OrderBy(t => t.CreatedAt).ThenBy(t => t.Id),
            "firstName" => descending
                ? query.OrderByDescending(t => t.FirstName).ThenByDescending(t => t.Id)
                : query.OrderBy(t => t.FirstName).ThenBy(t => t.Id),
            "lastName" => descending
                ? query.OrderByDescending(t => t.LastName).ThenByDescending(t => t.Id)
                : query.OrderBy(t => t.LastName).ThenBy(t => t.Id),
            "email" => descending
                ? query.OrderByDescending(t => t.Email).ThenByDescending(t => t.Id)
                : query.OrderBy(t => t.Email).ThenBy(t => t.Id),
            "createdAt" => descending
                ? query.OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Id)
                : query.OrderBy(t => t.CreatedAt).ThenBy(t => t.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(t => new TenantReadDto
            {
                Id = t.Id,
                FirstName = t.FirstName,
                LastName = t.LastName,
                Email = t.Email,
                Phone = t.Phone,
                CreatedAt = t.CreatedAt,
                UpdatedAt = t.UpdatedAt
            })
            .ToListAsync(cancellationToken);

        return new PagedResult<TenantReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public Task<TenantReadDto?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.Tenants
            .AsNoTracking()
            .Where(t => t.Id == id)
            .Select(t => new TenantReadDto
            {
                Id = t.Id,
                FirstName = t.FirstName,
                LastName = t.LastName,
                Email = t.Email,
                Phone = t.Phone,
                CreatedAt = t.CreatedAt,
                UpdatedAt = t.UpdatedAt
            })
            .FirstOrDefaultAsync(cancellationToken);
}
