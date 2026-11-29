using backend.Dtos.Common;
using backend.Dtos.Properties;

namespace backend.Services.Interfaces;

public interface IPropertyService
{
    Task<PagedResult<PropertyReadDto>> GetAllAsync(PagedQuery query);
    Task<PropertyReadDto?> GetByIdAsync(int id);
    Task<PropertyReadDto> CreateAsync(PropertyCreateDto dto);
    Task<PropertyReadDto?> UpdateAsync(int id, PropertyUpdateDto dto);
    Task<bool> DeleteAsync(int id);
}
