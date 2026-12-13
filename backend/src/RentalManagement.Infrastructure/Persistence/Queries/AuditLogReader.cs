using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Audit;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class AuditLogReader : IAuditLogReader
{
    private readonly AppDbContext _db;

    public AuditLogReader(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public async Task<PagedResult<AuditLogReadDto>> GetPagedAsync(
        PagedQuery paging,
        string? entity = null,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var query = _db.AuditLogs.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(entity))
            query = query.Where(a => a.EntityName == entity.Trim());

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(a =>
                a.Actor.Contains(search) ||
                a.Action.Contains(search) ||
                a.EntityName.Contains(search) ||
                a.Details != null && a.Details.Contains(search));
        }

        var total = await query.CountAsync(cancellationToken);
        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

        query = paging.SortBy switch
        {
            null => descending
                ? query.OrderByDescending(a => a.AtUtc).ThenByDescending(a => a.Id)
                : query.OrderBy(a => a.AtUtc).ThenBy(a => a.Id),
            "actor" => descending
                ? query.OrderByDescending(a => a.Actor).ThenByDescending(a => a.Id)
                : query.OrderBy(a => a.Actor).ThenBy(a => a.Id),
            "action" => descending
                ? query.OrderByDescending(a => a.Action).ThenByDescending(a => a.Id)
                : query.OrderBy(a => a.Action).ThenBy(a => a.Id),
            "entityName" => descending
                ? query.OrderByDescending(a => a.EntityName).ThenByDescending(a => a.Id)
                : query.OrderBy(a => a.EntityName).ThenBy(a => a.Id),
            "atUtc" => descending
                ? query.OrderByDescending(a => a.AtUtc).ThenByDescending(a => a.Id)
                : query.OrderBy(a => a.AtUtc).ThenBy(a => a.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(a => new AuditLogReadDto
            {
                Id = a.Id,
                Actor = a.Actor,
                Action = a.Action,
                EntityName = a.EntityName,
                EntityId = a.EntityId,
                Details = a.Details,
                AtUtc = a.AtUtc
            })
            .ToListAsync(cancellationToken);

        return new PagedResult<AuditLogReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }
}
