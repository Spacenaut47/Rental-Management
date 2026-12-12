using backend.Dtos.Common;
using backend.Dtos.Properties;

namespace backend.Services.Interfaces;

public interface IPropertyService
{
    Task<PagedResult<PropertyReadDto>> GetAllAsync(PagedQuery query, CancellationToken cancellationToken = default, int? knownTotal = null);
    Task<PropertyReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<PropertyReadDto> CreateAsync(PropertyCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<PropertyReadDto?> UpdateAsync(int id, PropertyUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
}
