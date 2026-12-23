using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Units;
using RentalManagement.Application.Persistence;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class UnitQueries : IUnitQueries
{
    private readonly AppDbContext _db;
    private readonly TimeProvider _timeProvider;

    public UnitQueries(AppDbContext db, TimeProvider timeProvider)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public async Task<PagedResult<UnitReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? propertyId,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var query = _db.Units.AsNoTracking();

        if (propertyId.HasValue)
            query = query.Where(u => u.PropertyId == propertyId.Value);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(u => u.UnitNumber.Contains(search));
        }

        var total = await query.CountAsync(cancellationToken);
        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

        query = paging.SortBy switch
        {
            null => descending
                ? query.OrderByDescending(u => u.Id).ThenByDescending(u => u.Id)
                : query.OrderBy(u => u.Id).ThenBy(u => u.Id),
            "unitNumber" => descending
                ? query.OrderByDescending(u => u.UnitNumber).ThenByDescending(u => u.Id)
                : query.OrderBy(u => u.UnitNumber).ThenBy(u => u.Id),
            "rent" => descending
                ? query.OrderByDescending(u => u.Rent).ThenByDescending(u => u.Id)
                : query.OrderBy(u => u.Rent).ThenBy(u => u.Id),
            "id" => descending
                ? query.OrderByDescending(u => u.Id).ThenByDescending(u => u.Id)
                : query.OrderBy(u => u.Id).ThenBy(u => u.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(u => new UnitReadDto
            {
                Id = u.Id,
                PropertyId = u.PropertyId,
                PropertyName = u.Property != null ? u.Property.Name : null,
                UnitNumber = u.UnitNumber,
                Bedrooms = u.Bedrooms,
                Bathrooms = u.Bathrooms,
                Rent = u.Rent,
                SizeSqFt = u.SizeSqFt,
                ConcurrencyStamp = u.ConcurrencyStamp,
                IsOccupied = u.Leases.Any(l =>
                    l.IsActive &&
                    l.StartDateUtc <= now &&
                    l.EndDateUtc > now)
            })
            .ToListAsync(cancellationToken);

        return new PagedResult<UnitReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public Task<UnitReadDto?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        return _db.Units
            .AsNoTracking()
            .Where(u => u.Id == id)
            .Select(u => new UnitReadDto
            {
                Id = u.Id,
                PropertyId = u.PropertyId,
                PropertyName = u.Property != null ? u.Property.Name : null,
                UnitNumber = u.UnitNumber,
                Bedrooms = u.Bedrooms,
                Bathrooms = u.Bathrooms,
                Rent = u.Rent,
                SizeSqFt = u.SizeSqFt,
                ConcurrencyStamp = u.ConcurrencyStamp,
                IsOccupied = u.Leases.Any(l =>
                    l.IsActive &&
                    l.StartDateUtc <= now &&
                    l.EndDateUtc > now)
            })
            .FirstOrDefaultAsync(cancellationToken);
    }
}
