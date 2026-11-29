using backend.Dtos.Common;
using backend.Dtos.Tenants;

namespace backend.Services.Interfaces;

public interface ITenantService
{
    Task<PagedResult<TenantReadDto>> GetAllAsync(PagedQuery query);
    Task<TenantReadDto?> GetByIdAsync(int id);
    Task<TenantReadDto> CreateAsync(TenantCreateDto dto, string actor);
    Task<TenantReadDto?> UpdateAsync(int id, TenantUpdateDto dto, string actor);
    Task<bool> DeleteAsync(int id, string actor);
}
