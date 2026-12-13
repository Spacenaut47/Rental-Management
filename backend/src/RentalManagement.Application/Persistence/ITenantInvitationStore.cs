using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.TenantInvitations;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface ITenantInvitationStore
{
    Task<TenantInvitation?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<TenantInvitation?> GetByTokenHashAsync(
        string tokenHash,
        CancellationToken cancellationToken = default);
    Task<bool> ExistsPendingAsync(
        string normalizedEmail,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default);
    Task<IReadOnlyList<TenantInvitation>> GetActiveAsync(
        string normalizedEmail,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Adds and saves the invitation, returning false when a database unique
    /// constraint rejected it (for example a concurrent duplicate token).
    /// </summary>
    Task<bool> TryAddAsync(TenantInvitation invitation, CancellationToken cancellationToken = default);
}

public interface ITenantInvitationQueries
{
    Task<PagedResult<TenantInvitationReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? tenantId,
        CancellationToken cancellationToken = default);
}
