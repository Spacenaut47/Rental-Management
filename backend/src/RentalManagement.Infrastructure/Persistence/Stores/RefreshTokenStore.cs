using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class RefreshTokenStore : IRefreshTokenStore
{
    private readonly AppDbContext _db;

    public RefreshTokenStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<RefreshToken?> GetByTokenHashAsync(
        string tokenHash,
        CancellationToken cancellationToken = default)
        => _db.RefreshTokens
            .Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == tokenHash, cancellationToken);

    public async Task<IReadOnlyList<RefreshToken>> GetActiveByFamilyAsync(
        string familyId,
        CancellationToken cancellationToken = default)
        => await _db.RefreshTokens
            .Where(t => t.FamilyId == familyId && t.RevokedAtUtc == null)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<RefreshToken>> GetActiveForUserAsync(
        int userId,
        CancellationToken cancellationToken = default)
        => await _db.RefreshTokens
            .Where(t => t.UserId == userId && t.RevokedAtUtc == null)
            .ToListAsync(cancellationToken);

    public void Add(RefreshToken token) => _db.RefreshTokens.Add(token);
}
