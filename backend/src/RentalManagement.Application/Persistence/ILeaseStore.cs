using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface ILeaseStore
{
    Task<Lease?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<Lease?> GetWithDetailsAsync(int id, CancellationToken cancellationToken = default);
    Task<bool> ExistsAsync(int id, CancellationToken cancellationToken = default);
    Task<bool> HasOverlapAsync(
        int unitId,
        DateTime startDateUtc,
        DateTime endDateUtc,
        int? excludeLeaseId,
        CancellationToken cancellationToken = default);
    Task<bool> HasPaymentsAsync(int leaseId, CancellationToken cancellationToken = default);
    Task<bool> HasAgreementsAsync(int leaseId, CancellationToken cancellationToken = default);
    Task<bool> HasActiveLeaseForTenantUnitAsync(
        int tenantId,
        int unitId,
        DateTime asOfUtc,
        CancellationToken cancellationToken = default);
    void Add(Lease lease);
    void Remove(Lease lease);
}

public interface ILeaseQueries
{
    Task<PagedResult<LeaseReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? unitId,
        int? tenantId,
        bool? active,
        int? propertyId = null,
        CancellationToken cancellationToken = default);

    Task<LeaseReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
}
