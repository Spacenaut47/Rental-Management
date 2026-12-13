using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface IUserStore
{
    Task<User?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<User?> FindByNormalizedIdentifierAsync(
        string normalizedIdentifier,
        CancellationToken cancellationToken = default);
    Task<string?> GetSecurityStampAsync(int userId, CancellationToken cancellationToken = default);
    Task<bool> ExistsByNormalizedUsernameAsync(
        string normalizedUsername,
        CancellationToken cancellationToken = default);
    Task<bool> ExistsByNormalizedEmailAsync(
        string normalizedEmail,
        CancellationToken cancellationToken = default);
    void Add(User user);
}
