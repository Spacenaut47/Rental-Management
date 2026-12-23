using AutoMapper;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Units;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Services;

public sealed class UnitService : IUnitService
{
    private readonly IUnitStore _store;
    private readonly IUnitQueries _queries;
    private readonly IPropertyStore _properties;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly IMapper _mapper;
    private readonly TimeProvider _timeProvider;

    public UnitService(
        IUnitStore store,
        IUnitQueries queries,
        IPropertyStore properties,
        IUnitOfWork uow,
        IAuditLogWriter audit,
        IMapper mapper,
        TimeProvider timeProvider)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _properties = properties ?? throw new ArgumentNullException(nameof(properties));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public Task<PagedResult<UnitReadDto>> GetAllAsync(
        PagedQuery query,
        int? propertyId = null,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(query, propertyId, cancellationToken);

    public Task<UnitReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _queries.GetByIdAsync(id, cancellationToken);

    public Task<UnitReadDto> CreateAsync(
        UnitCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            if (!await _properties.ExistsAsync(dto.PropertyId, ct))
                throw new ArgumentException("Property does not exist.");

            if (await _store.ExistsUnitNumberAsync(dto.PropertyId, dto.UnitNumber, null, ct))
                throw new InvalidOperationException("A unit with this number already exists for this property.");

            var entity = _mapper.Map<Unit>(dto);
            _store.Add(entity);
            await _uow.SaveChangesAsync(ct);

            await _audit.AddAsync(
                actor,
                "Created",
                nameof(Unit),
                entity.Id,
                $"Unit {entity.UnitNumber} @ Property {entity.PropertyId}",
                ct);
            await _uow.SaveChangesAsync(ct);

            var result = _mapper.Map<UnitReadDto>(entity);
            result.IsOccupied = false;
            return result;
        }, cancellationToken);

    public Task<UnitReadDto?> UpdateAsync(
        int id,
        UnitUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<UnitReadDto?>(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return null;

            var isOccupied = await _store.IsOccupiedAsync(id, _timeProvider.GetUtcNow().UtcDateTime, ct);

            if ((dto.PropertyId != existing.PropertyId || dto.UnitNumber != existing.UnitNumber) &&
                await _store.ExistsUnitNumberAsync(dto.PropertyId, dto.UnitNumber, id, ct))
            {
                throw new InvalidOperationException("A unit with this number already exists for this property.");
            }

            if (dto.PropertyId != existing.PropertyId)
            {
                if (!await _properties.ExistsAsync(dto.PropertyId, ct))
                    throw new ArgumentException("Property does not exist.");

                if (await _store.HasLeasesAsync(id, ct) ||
                    await _store.HasMaintenanceRequestsAsync(id, ct))
                {
                    throw new InvalidOperationException(
                        "Cannot move a unit that is referenced by leases or maintenance requests.");
                }
            }

            if (dto.ConcurrencyStamp.HasValue)
                _uow.SetOriginalConcurrencyStamp(existing, dto.ConcurrencyStamp.Value);

            _mapper.Map(dto, existing);
            existing.ConcurrencyStamp = Guid.NewGuid();

            await _audit.AddAsync(
                actor,
                "Updated",
                nameof(Unit),
                existing.Id,
                $"Unit {existing.UnitNumber} updated",
                ct);
            await _uow.SaveChangesAsync(ct);

            var result = _mapper.Map<UnitReadDto>(existing);
            result.IsOccupied = isOccupied;
            return result;
        }, cancellationToken);

    public Task<bool> DeleteAsync(
        int id,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return false;

            if (await _store.HasLeasesAsync(id, ct))
                throw new InvalidOperationException("Cannot delete a unit that is referenced by leases.");

            if (await _store.HasMaintenanceRequestsAsync(id, ct))
                throw new InvalidOperationException("Cannot delete a unit with maintenance requests.");

            _store.Remove(existing);
            await _audit.AddAsync(
                actor,
                "Deleted",
                nameof(Unit),
                id,
                $"Unit {existing.UnitNumber} deleted",
                ct);
            await _uow.SaveChangesAsync(ct);

            return true;
        }, cancellationToken);
}
