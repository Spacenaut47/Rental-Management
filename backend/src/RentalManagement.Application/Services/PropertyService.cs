using AutoMapper;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Services;

public sealed class PropertyService : IPropertyService
{
    private readonly IPropertyStore _store;
    private readonly IPropertyQueries _queries;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly IMapper _mapper;
    private readonly TimeProvider _timeProvider;

    public PropertyService(
        IPropertyStore store,
        IPropertyQueries queries,
        IUnitOfWork uow,
        IAuditLogWriter audit,
        IMapper mapper,
        TimeProvider timeProvider)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public Task<PagedResult<PropertyReadDto>> GetAllAsync(
        PagedQuery query,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(query, cancellationToken);

    public Task<PropertyReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _queries.GetByIdAsync(id, cancellationToken);

    public Task<PropertyReadDto> CreateAsync(
        PropertyCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var entity = _mapper.Map<Property>(dto);
            _store.Add(entity);
            await _uow.SaveChangesAsync(ct);

            await _audit.AddAsync(
                actor,
                "Created",
                nameof(Property),
                entity.Id,
                $"Property {entity.Name} ({entity.City}, {entity.State})",
                ct);
            await _uow.SaveChangesAsync(ct);

            return _mapper.Map<PropertyReadDto>(entity);
        }, cancellationToken);

    public Task<PropertyReadDto?> UpdateAsync(
        int id,
        PropertyUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<PropertyReadDto?>(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return null;

            _mapper.Map(dto, existing);
            existing.UpdatedAt = _timeProvider.GetUtcNow().UtcDateTime;

            await _audit.AddAsync(
                actor,
                "Updated",
                nameof(Property),
                existing.Id,
                $"Property {existing.Name} ({existing.City}, {existing.State}) updated",
                ct);
            await _uow.SaveChangesAsync(ct);

            return _mapper.Map<PropertyReadDto>(existing);
        }, cancellationToken);

    public Task<bool> DeleteAsync(
        int id,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return false;

            if (await _store.HasUnitsAsync(id, ct))
                throw new InvalidOperationException("Cannot delete a property that still has units.");

            if (await _store.HasMaintenanceRequestsAsync(id, ct))
                throw new InvalidOperationException("Cannot delete a property with maintenance requests.");

            _store.Remove(existing);
            await _audit.AddAsync(
                actor,
                "Deleted",
                nameof(Property),
                id,
                $"Property {existing.Name} deleted",
                ct);
            await _uow.SaveChangesAsync(ct);

            return true;
        }, cancellationToken);
}
