using backend.Dtos.Common;
using backend.Dtos.Tenants;

namespace backend.Services.Interfaces;

public interface ITenantService
{
    Task<PagedResult<TenantReadDto>> GetAllAsync(PagedQuery query, CancellationToken cancellationToken = default, int? knownTotal = null);
    Task<TenantReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<TenantReadDto> CreateAsync(TenantCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<TenantReadDto?> UpdateAsync(int id, TenantUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
}
