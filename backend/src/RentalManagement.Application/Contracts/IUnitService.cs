using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Units;

namespace RentalManagement.Application.Contracts;

public interface IUnitService
{
    Task<PagedResult<UnitReadDto>> GetAllAsync(
        PagedQuery query,
        int? propertyId = null,
        CancellationToken cancellationToken = default);
    Task<UnitReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<UnitReadDto> CreateAsync(UnitCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<UnitReadDto?> UpdateAsync(int id, UnitUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
}
