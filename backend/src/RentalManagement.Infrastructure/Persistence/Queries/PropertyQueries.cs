using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class PropertyQueries : IPropertyQueries
{
    private readonly AppDbContext _db;

    public PropertyQueries(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public async Task<PagedResult<PropertyReadDto>> GetPagedAsync(
        PagedQuery paging,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var query = _db.Properties.AsNoTracking();

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(p =>
                p.Name.Contains(search) ||
                p.AddressLine1.Contains(search) ||
                p.City.Contains(search) ||
                p.State.Contains(search) ||
                p.Country.Contains(search));
        }

        var total = await query.CountAsync(cancellationToken);
        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

        query = paging.SortBy switch
        {
            null => descending
                ? query.OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.CreatedAt).ThenBy(p => p.Id),
            "name" => descending
                ? query.OrderByDescending(p => p.Name).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.Name).ThenBy(p => p.Id),
            "city" => descending
                ? query.OrderByDescending(p => p.City).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.City).ThenBy(p => p.Id),
            "createdAt" => descending
                ? query.OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.CreatedAt).ThenBy(p => p.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(p => new PropertyReadDto
            {
                Id = p.Id,
                Name = p.Name,
                Description = p.Description,
                AddressLine1 = p.AddressLine1,
                AddressLine2 = p.AddressLine2,
                City = p.City,
                State = p.State,
                Zip = p.Zip,
                Country = p.Country,
                CreatedAt = p.CreatedAt,
                UpdatedAt = p.UpdatedAt
            })
            .ToListAsync(cancellationToken);

        return new PagedResult<PropertyReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public Task<PropertyReadDto?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.Properties
            .AsNoTracking()
            .Where(p => p.Id == id)
            .Select(p => new PropertyReadDto
            {
                Id = p.Id,
                Name = p.Name,
                Description = p.Description,
                AddressLine1 = p.AddressLine1,
                AddressLine2 = p.AddressLine2,
                City = p.City,
                State = p.State,
                Zip = p.Zip,
                Country = p.Country,
                CreatedAt = p.CreatedAt,
                UpdatedAt = p.UpdatedAt
            })
            .FirstOrDefaultAsync(cancellationToken);
}
