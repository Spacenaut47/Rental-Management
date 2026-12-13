using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class TenantInvitationStore : ITenantInvitationStore
{
    private readonly AppDbContext _db;

    public TenantInvitationStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<TenantInvitation?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.TenantInvitations.FirstOrDefaultAsync(i => i.Id == id, cancellationToken);

    public Task<TenantInvitation?> GetByTokenHashAsync(
        string tokenHash,
        CancellationToken cancellationToken = default)
        => _db.TenantInvitations
            .Include(i => i.Tenant)
            .FirstOrDefaultAsync(i => i.TokenHash == tokenHash, cancellationToken);

    public Task<bool> ExistsPendingAsync(
        string normalizedEmail,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default)
        => _db.TenantInvitations.AnyAsync(
            i => i.NormalizedEmail == normalizedEmail &&
                 i.AcceptedAtUtc == null &&
                 i.RevokedAtUtc == null &&
                 i.ExpiresAtUtc > asOfUtc,
            cancellationToken);

    public async Task<IReadOnlyList<TenantInvitation>> GetActiveAsync(
        string normalizedEmail,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default)
        => await _db.TenantInvitations
            .Where(i => i.NormalizedEmail == normalizedEmail &&
                        i.AcceptedAtUtc == null &&
                        i.RevokedAtUtc == null &&
                        i.ExpiresAtUtc > asOfUtc)
            .ToListAsync(cancellationToken);

    public async Task<bool> TryAddAsync(
        TenantInvitation invitation,
        CancellationToken cancellationToken = default)
    {
        _db.TenantInvitations.Add(invitation);
        try
        {
            await _db.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateException)
        {
            // The insert lost a race against a concurrent writer. Detach the
            // failed entry so the surrounding transaction can still surface a
            // domain-level conflict to the caller.
            _db.Entry(invitation).State = EntityState.Detached;
            return false;
        }
    }
}
