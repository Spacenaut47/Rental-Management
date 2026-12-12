using backend.Dtos.Common;
using backend.Dtos.Leases;

namespace backend.Services.Interfaces;

public interface ILeaseService
{
    Task<PagedResult<LeaseReadDto>> GetAllAsync(
        PagedQuery query,
        int? unitId = null,
        int? tenantId = null,
        bool? active = null,
        CancellationToken cancellationToken = default, int? knownTotal = null);
    Task<LeaseReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<LeaseReadDto> CreateAsync(LeaseCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<LeaseReadDto?> UpdateAsync(int id, LeaseUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
}
