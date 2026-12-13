using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class UserStore : IUserStore
{
    private readonly AppDbContext _db;

    public UserStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<User?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _db.Users.FirstOrDefaultAsync(u => u.Id == id, cancellationToken);

    public Task<User?> FindByNormalizedIdentifierAsync(
        string normalizedIdentifier,
        CancellationToken cancellationToken = default)
        => _db.Users.FirstOrDefaultAsync(
            u => u.NormalizedEmail == normalizedIdentifier ||
                 u.NormalizedUsername == normalizedIdentifier,
            cancellationToken);

    public Task<string?> GetSecurityStampAsync(
        int userId,
        CancellationToken cancellationToken = default)
        => _db.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => u.SecurityStamp)
            .FirstOrDefaultAsync(cancellationToken);

    public Task<bool> ExistsByNormalizedUsernameAsync(
        string normalizedUsername,
        CancellationToken cancellationToken = default)
        => _db.Users.AnyAsync(u => u.NormalizedUsername == normalizedUsername, cancellationToken);

    public Task<bool> ExistsByNormalizedEmailAsync(
        string normalizedEmail,
        CancellationToken cancellationToken = default)
        => _db.Users.AnyAsync(u => u.NormalizedEmail == normalizedEmail, cancellationToken);

    public void Add(User user) => _db.Users.Add(user);
}
