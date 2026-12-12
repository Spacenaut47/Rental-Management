using backend.Dtos.Common;
using backend.Dtos.Units;

namespace backend.Services.Interfaces;

public interface IUnitService
{
    Task<PagedResult<UnitReadDto>> GetAllAsync(
        PagedQuery query,
        int? propertyId = null,
        CancellationToken cancellationToken = default, int? knownTotal = null);
    Task<UnitReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<UnitReadDto> CreateAsync(UnitCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<UnitReadDto?> UpdateAsync(int id, UnitUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
}
