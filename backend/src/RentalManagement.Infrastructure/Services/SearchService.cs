using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Search;
using RentalManagement.Infrastructure.Persistence;

namespace RentalManagement.Infrastructure.Services;

public sealed partial class SearchService : ISearchService
{
    private const int MaxPerEntity = 5;
    private const int MaxResults = 20;
    private const string LikeEscapeCharacter = "\\";

    [GeneratedRegex(
        @"^(PROP|UNT|TEN|LSE|PAY)-?(\d+)$",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
        matchTimeoutMilliseconds: 100)]
    private static partial Regex EntityCodeRegex();

    private readonly AppDbContext _db;

    public SearchService(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public async Task<IReadOnlyList<GlobalSearchResultDto>> SearchAsync(
        string? query,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(query)) return Array.Empty<GlobalSearchResultDto>();

        var trimmed = query.Trim();
        var term = BuildContainsPattern(trimmed);
        var (exactPrefix, exactId) = TryParseEntityCode(trimmed);
        int? exactPropertyId = exactPrefix == "PROP" ? exactId : null;
        int? exactTenantId = exactPrefix == "TEN" ? exactId : null;
        int? exactUnitId = exactPrefix == "UNT" ? exactId : null;
        int? exactLeaseId = exactPrefix == "LSE" ? exactId : null;
        int? exactPaymentId = exactPrefix == "PAY" ? exactId : null;

        var hits = new List<SearchHit>();

        var properties = await _db.Properties
            .AsNoTracking()
            .Where(p =>
                p.Id == exactPropertyId ||
                EF.Functions.Like(p.Name, term, LikeEscapeCharacter) ||
                EF.Functions.Like(p.AddressLine1, term, LikeEscapeCharacter) ||
                p.AddressLine2 != null && EF.Functions.Like(p.AddressLine2, term, LikeEscapeCharacter) ||
                EF.Functions.Like(p.City, term, LikeEscapeCharacter))
            .OrderByDescending(p => p.Id == exactPropertyId)
            .ThenByDescending(p => p.CreatedAt)
            .ThenByDescending(p => p.Id)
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
                Href = $"/properties/{p.Id}"
            },
            p.CreatedAt,
            p.Id == exactPropertyId)));

        var tenants = await _db.Tenants
            .AsNoTracking()
            .Where(t =>
                t.Id == exactTenantId ||
                EF.Functions.Like(t.FirstName, term, LikeEscapeCharacter) ||
                EF.Functions.Like(t.LastName, term, LikeEscapeCharacter) ||
                EF.Functions.Like(t.Email, term, LikeEscapeCharacter))
            .OrderByDescending(t => t.Id == exactTenantId)
            .ThenByDescending(t => t.CreatedAt)
            .ThenByDescending(t => t.Id)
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
                Href = $"/tenants/{t.Id}"
            },
            t.CreatedAt,
            t.Id == exactTenantId)));

        var units = await _db.Units
            .AsNoTracking()
            .Where(u =>
                u.Id == exactUnitId ||
                EF.Functions.Like(u.UnitNumber, term, LikeEscapeCharacter))
            .OrderByDescending(u => u.Id == exactUnitId)
            .ThenByDescending(u => u.Id)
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
            null,
            u.Id == exactUnitId)));

        var leases = await _db.Leases
            .AsNoTracking()
            .Where(l =>
                l.Id == exactLeaseId ||
                l.LeaseTenants.Any(lt =>
                    lt.Tenant != null && (
                        EF.Functions.Like(lt.Tenant.FirstName, term, LikeEscapeCharacter) ||
                        EF.Functions.Like(lt.Tenant.LastName, term, LikeEscapeCharacter))) ||
                l.Unit != null && EF.Functions.Like(l.Unit.UnitNumber, term, LikeEscapeCharacter))
            .OrderByDescending(l => l.Id == exactLeaseId)
            .ThenByDescending(l => l.CreatedAtUtc)
            .ThenByDescending(l => l.Id)
            .Take(MaxPerEntity)
            .Select(l => new
            {
                l.Id,
                FirstName = l.LeaseTenants
                    .OrderBy(lt => lt.Role)
                    .ThenBy(lt => lt.TenantId)
                    .Select(lt => lt.Tenant != null ? lt.Tenant.FirstName : string.Empty)
                    .FirstOrDefault() ?? string.Empty,
                LastName = l.LeaseTenants
                    .OrderBy(lt => lt.Role)
                    .ThenBy(lt => lt.TenantId)
                    .Select(lt => lt.Tenant != null ? lt.Tenant.LastName : string.Empty)
                    .FirstOrDefault() ?? string.Empty,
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
                Href = $"/leases/{l.Id}"
            },
            l.CreatedAtUtc,
            l.Id == exactLeaseId)));

        var payments = await _db.Payments
            .AsNoTracking()
            .Where(p =>
                p.Id == exactPaymentId ||
                p.Reference != null && EF.Functions.Like(p.Reference, term, LikeEscapeCharacter) ||
                p.Notes != null && EF.Functions.Like(p.Notes, term, LikeEscapeCharacter))
            .OrderByDescending(p => p.Id == exactPaymentId)
            .ThenByDescending(p => p.PaidOnUtc)
            .ThenByDescending(p => p.Id)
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
            p.PaidOnUtc,
            p.Id == exactPaymentId)));

        return hits
            .OrderByDescending(hit => hit.Exact)
            .ThenByDescending(hit => hit.SortAt)
            .ThenByDescending(hit => hit.Result.Id)
            .DistinctBy(hit => (hit.Result.EntityType, hit.Result.Id))
            .Take(MaxResults)
            .Select(hit => hit.Result)
            .ToList();
    }

    private static (string? Prefix, int Id) TryParseEntityCode(string value)
    {
        var match = EntityCodeRegex().Match(value);
        if (!match.Success) return (null, 0);
        if (!int.TryParse(match.Groups[2].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var id) || id <= 0)
            return (null, 0);
        return (match.Groups[1].Value.ToUpperInvariant(), id);
    }

    private static string BuildContainsPattern(string value)
    {
        var escaped = value
            .Replace(LikeEscapeCharacter, LikeEscapeCharacter + LikeEscapeCharacter, StringComparison.Ordinal)
            .Replace("%", LikeEscapeCharacter + "%", StringComparison.Ordinal)
            .Replace("_", LikeEscapeCharacter + "_", StringComparison.Ordinal);
        return $"%{escaped}%";
    }

    private readonly record struct SearchHit(GlobalSearchResultDto Result, DateTime? SortAt, bool Exact = false);
}
