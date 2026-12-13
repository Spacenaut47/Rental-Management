using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface IPropertyStore
{
    Task<Property?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<bool> ExistsAsync(int id, CancellationToken cancellationToken = default);
    Task<bool> HasUnitsAsync(int propertyId, CancellationToken cancellationToken = default);
    Task<bool> HasMaintenanceRequestsAsync(int propertyId, CancellationToken cancellationToken = default);
    void Add(Property property);
    void Remove(Property property);
}

public interface IPropertyQueries
{
    Task<PagedResult<PropertyReadDto>> GetPagedAsync(
        PagedQuery paging,
        CancellationToken cancellationToken = default);

    Task<PropertyReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
}
