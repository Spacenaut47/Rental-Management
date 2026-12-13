using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class PasswordResetTokenStore : IPasswordResetTokenStore
{
    private readonly AppDbContext _db;

    public PasswordResetTokenStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<PasswordResetToken?> GetByTokenHashAsync(
        string tokenHash,
        CancellationToken cancellationToken = default)
        => _db.PasswordResetTokens
            .Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == tokenHash, cancellationToken);

    public async Task<IReadOnlyList<PasswordResetToken>> GetActiveForUserAsync(
        int userId,
        CancellationToken cancellationToken = default)
        => await _db.PasswordResetTokens
            .Where(t => t.UserId == userId && t.UsedAtUtc == null && t.RevokedAtUtc == null)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<PasswordResetToken>> GetOtherActiveForUserAsync(
        int userId,
        int excludeTokenId,
        CancellationToken cancellationToken = default)
        => await _db.PasswordResetTokens
            .Where(t => t.UserId == userId &&
                        t.Id != excludeTokenId &&
                        t.UsedAtUtc == null &&
                        t.RevokedAtUtc == null)
            .ToListAsync(cancellationToken);

    public void Add(PasswordResetToken token) => _db.PasswordResetTokens.Add(token);
}
