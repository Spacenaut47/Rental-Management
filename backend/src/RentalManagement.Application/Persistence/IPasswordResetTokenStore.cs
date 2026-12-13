using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface IPasswordResetTokenStore
{
    Task<PasswordResetToken?> GetByTokenHashAsync(
        string tokenHash,
        CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PasswordResetToken>> GetActiveForUserAsync(
        int userId,
        CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PasswordResetToken>> GetOtherActiveForUserAsync(
        int userId,
        int excludeTokenId,
        CancellationToken cancellationToken = default);
    void Add(PasswordResetToken token);
}
