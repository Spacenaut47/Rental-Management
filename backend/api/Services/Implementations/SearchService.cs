using System.Globalization;
using backend.Domain.Entities;
using backend.Dtos.Search;
using backend.Repositories.Interfaces;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class SearchService : ISearchService
{
    private const int MaxPerEntity = 5;
    private const int MaxResults = 20;

    private readonly IUnitOfWork _uow;

    public SearchService(IUnitOfWork uow)
        => _uow = uow ?? throw new ArgumentNullException(nameof(uow));

    public async Task<IReadOnlyList<GlobalSearchResultDto>> SearchAsync(
        string? query,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(query)) return Array.Empty<GlobalSearchResultDto>();

        var term = query.Trim().ToLowerInvariant();
        var hits = new List<SearchHit>();

        var properties = await _uow.Properties.Query().AsNoTracking()
            .Where(p =>
                p.Name.ToLower().Contains(term) ||
                p.AddressLine1.ToLower().Contains(term) ||
                p.AddressLine2 != null && p.AddressLine2.ToLower().Contains(term) ||
                p.City.ToLower().Contains(term))
            .OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
            .Take(MaxPerEntity)
            .Select(p => new { p.Id, p.Name, p.AddressLine1, p.City, p.CreatedAt })
            .ToListAsync(cancellationToken);

        hits.AddRange(properties.Select(p => new SearchHit(
            new GlobalSearchResultDto
            {
                EntityType = "Property",
                Id = p.Id,
                Title = p.Name,
                Subtitle = $"{p.AddressLine1}, {p.City}",
                Href = $"/properties?edit={p.Id}"
            },
            p.CreatedAt)));

        var tenants = await _uow.GetRepository<Tenant>().Query().AsNoTracking()
            .Where(t =>
                t.FirstName.ToLower().Contains(term) ||
                t.LastName.ToLower().Contains(term) ||
                t.Email.ToLower().Contains(term))
            .OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Id)
            .Take(MaxPerEntity)
            .Select(t => new { t.Id, t.FirstName, t.LastName, t.Email, t.CreatedAt })
            .ToListAsync(cancellationToken);

        hits.AddRange(tenants.Select(t => new SearchHit(
            new GlobalSearchResultDto
            {
                EntityType = "Tenant",
                Id = t.Id,
                Title = $"{t.FirstName} {t.LastName}",
                Subtitle = t.Email,
                Href = $"/tenants?edit={t.Id}"
            },
            t.CreatedAt)));

        var units = await _uow.Units.Query().AsNoTracking()
            .Where(u => u.UnitNumber.ToLower().Contains(term))
            .OrderByDescending(u => u.Id)
            .Take(MaxPerEntity)
            .Select(u => new
            {
                u.Id,
                u.UnitNumber,
                PropertyName = u.Property != null ? u.Property.Name : string.Empty
            })
            .ToListAsync(cancellationToken);

        hits.AddRange(units.Select(u => new SearchHit(
            new GlobalSearchResultDto
            {
                EntityType = "Unit",
                Id = u.Id,
                Title = u.UnitNumber,
                Subtitle = u.PropertyName,
                Href = $"/units?edit={u.Id}"
            },
            null)));

        var leases = await _uow.GetRepository<Lease>().Query().AsNoTracking()
            .Where(l =>
                l.Tenant != null && (
                    l.Tenant.FirstName.ToLower().Contains(term) ||
                    l.Tenant.LastName.ToLower().Contains(term)) ||
                l.Unit != null && l.Unit.UnitNumber.ToLower().Contains(term))
            .OrderByDescending(l => l.CreatedAtUtc).ThenByDescending(l => l.Id)
            .Take(MaxPerEntity)
            .Select(l => new
            {
                l.Id,
                FirstName = l.Tenant != null ? l.Tenant.FirstName : string.Empty,
                LastName = l.Tenant != null ? l.Tenant.LastName : string.Empty,
                UnitNumber = l.Unit != null ? l.Unit.UnitNumber : string.Empty,
                l.CreatedAtUtc
            })
            .ToListAsync(cancellationToken);

        hits.AddRange(leases.Select(l => new SearchHit(
            new GlobalSearchResultDto
            {
                EntityType = "Lease",
                Id = l.Id,
                Title = $"{l.FirstName} {l.LastName}",
                Subtitle = l.UnitNumber,
                Href = $"/leases?edit={l.Id}"
            },
            l.CreatedAtUtc)));

        var payments = await _uow.GetRepository<Payment>().Query().AsNoTracking()
            .Where(p =>
                p.Reference != null && p.Reference.ToLower().Contains(term) ||
                p.Notes != null && p.Notes.ToLower().Contains(term))
            .OrderByDescending(p => p.PaidOnUtc).ThenByDescending(p => p.Id)
            .Take(MaxPerEntity)
            .Select(p => new { p.Id, p.Reference, p.Notes, p.Amount, p.PaidOnUtc })
            .ToListAsync(cancellationToken);

        hits.AddRange(payments.Select(p => new SearchHit(
            new GlobalSearchResultDto
            {
                EntityType = "Payment",
                Id = p.Id,
                Title = p.Reference ?? $"Payment #{p.Id}",
                Subtitle = p.Notes ?? p.Amount.ToString("0.00", CultureInfo.InvariantCulture),
                Href = $"/payments?edit={p.Id}"
            },
            p.PaidOnUtc)));

        return hits
            .OrderByDescending(hit => hit.SortAt)
            .ThenByDescending(hit => hit.Result.Id)
            .Take(MaxResults)
            .Select(hit => hit.Result)
            .ToList();
    }

    private readonly record struct SearchHit(GlobalSearchResultDto Result, DateTime? SortAt);
}
