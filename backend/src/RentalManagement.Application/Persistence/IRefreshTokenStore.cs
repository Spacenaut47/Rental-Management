using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface IRefreshTokenStore
{
    Task<RefreshToken?> GetByTokenHashAsync(
        string tokenHash,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<RefreshToken>> GetActiveByFamilyAsync(
        string familyId,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<RefreshToken>> GetActiveForUserAsync(
        int userId,
        CancellationToken cancellationToken = default);

    void Add(RefreshToken token);
}
