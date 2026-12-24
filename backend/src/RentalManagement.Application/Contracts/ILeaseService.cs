using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Leases;

namespace RentalManagement.Application.Contracts;

public interface ILeaseService
{
    Task<PagedResult<LeaseReadDto>> GetAllAsync(
        PagedQuery query,
        int? unitId = null,
        int? tenantId = null,
        bool? active = null,
        int? propertyId = null,
        CancellationToken cancellationToken = default);
    Task<LeaseReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<LeaseReadDto> CreateAsync(LeaseCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<LeaseReadDto?> UpdateAsync(int id, LeaseUpdateDto dto, string actor, CancellationToken cancellationToken = default);

    /// <summary>
    /// Flips the persisted active flag server-side (with the same overlap and
    /// termination-date rules as a full update), so clients never toggle from
    /// a stale snapshot or overwrite unrelated fields.
    /// </summary>
    Task<LeaseReadDto?> ToggleActiveAsync(int id, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
}
