using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Tenants;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface ITenantStore
{
    Task<Tenant?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<Tenant?> FindByUserIdAsync(int userId, CancellationToken cancellationToken = default);
    Task<bool> ExistsAsync(int id, CancellationToken cancellationToken = default);
    Task<bool> ExistsByNormalizedEmailAsync(
        string normalizedEmail,
        CancellationToken cancellationToken = default);
    Task<bool> HasLeasesAsync(int tenantId, CancellationToken cancellationToken = default);
    Task<bool> HasMaintenanceRequestsAsync(int tenantId, CancellationToken cancellationToken = default);
    void Add(Tenant tenant);
    void Remove(Tenant tenant);
}

public interface ITenantQueries
{
    Task<PagedResult<TenantReadDto>> GetPagedAsync(
        PagedQuery paging,
        CancellationToken cancellationToken = default);

    Task<TenantReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
}
