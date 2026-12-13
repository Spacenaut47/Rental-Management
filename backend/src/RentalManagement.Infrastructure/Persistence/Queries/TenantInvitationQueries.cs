using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.TenantInvitations;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class TenantInvitationQueries : ITenantInvitationQueries
{
    private readonly AppDbContext _db;
    private readonly TimeProvider _timeProvider;

    public TenantInvitationQueries(AppDbContext db, TimeProvider timeProvider)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public async Task<PagedResult<TenantInvitationReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? tenantId,
        CancellationToken cancellationToken = default)
    {
        paging.Normalize();
        var query = _db.TenantInvitations.AsNoTracking();

        if (tenantId.HasValue)
            query = query.Where(i => i.TenantId == tenantId.Value);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            var normalized = search.ToUpperInvariant();
            query = query.Where(i =>
                i.Email.Contains(search) || i.NormalizedEmail.Contains(normalized));
        }

        var total = await query.CountAsync(cancellationToken);
        var entities = await query
            .OrderByDescending(i => i.CreatedAtUtc)
            .ThenByDescending(i => i.Id)
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .ToListAsync(cancellationToken);

        var now = _timeProvider.GetUtcNow().UtcDateTime;
        return new PagedResult<TenantInvitationReadDto>
        {
            Items = entities.Select(i => Map(i, now)).ToList(),
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    private static TenantInvitationReadDto Map(TenantInvitation invitation, DateTime now) => new()
    {
        Id = invitation.Id,
        TenantId = invitation.TenantId,
        Email = invitation.Email,
        CreatedBy = invitation.CreatedBy,
        CreatedAtUtc = invitation.CreatedAtUtc,
        ExpiresAtUtc = invitation.ExpiresAtUtc,
        AcceptedAtUtc = invitation.AcceptedAtUtc,
        RevokedAtUtc = invitation.RevokedAtUtc,
        Status = StatusOf(invitation, now)
    };

    private static string StatusOf(TenantInvitation invitation, DateTime now)
    {
        if (invitation.AcceptedAtUtc is not null) return "Accepted";
        if (invitation.RevokedAtUtc is not null) return "Revoked";
        if (invitation.ExpiresAtUtc <= now) return "Expired";
        return "Pending";
    }
}
