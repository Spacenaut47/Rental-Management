using AutoMapper;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Services;

public sealed class LeaseService : ILeaseService
{
    private readonly ILeaseStore _store;
    private readonly ILeaseQueries _queries;
    private readonly IUnitStore _units;
    private readonly ITenantStore _tenants;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly IMapper _mapper;
    private readonly TimeProvider _timeProvider;

    public LeaseService(
        ILeaseStore store,
        ILeaseQueries queries,
        IUnitStore units,
        ITenantStore tenants,
        IUnitOfWork uow,
        IAuditLogWriter audit,
        IMapper mapper,
        TimeProvider timeProvider)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _units = units ?? throw new ArgumentNullException(nameof(units));
        _tenants = tenants ?? throw new ArgumentNullException(nameof(tenants));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public Task<PagedResult<LeaseReadDto>> GetAllAsync(
        PagedQuery query,
        int? unitId = null,
        int? tenantId = null,
        bool? active = null,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(query, unitId, tenantId, active, cancellationToken);

    public Task<LeaseReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _queries.GetByIdAsync(id, cancellationToken);

    public Task<LeaseReadDto> CreateAsync(
        LeaseCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        if (dto.StartDateUtc >= dto.EndDateUtc)
            throw new ArgumentException("Start date must be before end date.");

        return _uow.ExecuteInTransactionAsync(async ct =>
        {
            if (!await _units.ExistsAsync(dto.UnitId, ct))
                throw new ArgumentException("Unit does not exist.");

            if (!await _tenants.ExistsAsync(dto.TenantId, ct))
                throw new ArgumentException("Tenant does not exist.");

            if (await _store.HasOverlapAsync(dto.UnitId, dto.StartDateUtc, dto.EndDateUtc, null, ct))
                throw new InvalidOperationException("Unit already has an active overlapping lease.");

            var entity = _mapper.Map<Lease>(dto);
            entity.IsActive = true;
            _store.Add(entity);
            await _uow.SaveChangesAsync(ct);

            await _audit.AddAsync(
                actor,
                "Created",
                nameof(Lease),
                entity.Id,
                $"Lease for Unit {entity.UnitId} to Tenant {entity.TenantId}",
                ct);
            await _uow.SaveChangesAsync(ct);

            return ToReadDto(entity);
        }, cancellationToken);
    }

    public Task<LeaseReadDto?> UpdateAsync(
        int id,
        LeaseUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<LeaseReadDto?>(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return null;

            if (dto.StartDateUtc >= dto.EndDateUtc)
                throw new ArgumentException("Start date must be before end date.");

            if ((dto.UnitId != existing.UnitId || dto.TenantId != existing.TenantId) &&
                await _store.HasPaymentsAsync(id, ct))
            {
                throw new InvalidOperationException(
                    "Cannot change the unit or tenant on a lease with payment history.");
            }

            if ((dto.UnitId != existing.UnitId || dto.TenantId != existing.TenantId) &&
                await _store.HasAgreementsAsync(id, ct))
            {
                throw new InvalidOperationException(
                    "Cannot change the unit or tenant on a lease with lease agreements.");
            }

            if (!await _units.ExistsAsync(dto.UnitId, ct))
                throw new ArgumentException("Unit does not exist.");

            if (!await _tenants.ExistsAsync(dto.TenantId, ct))
                throw new ArgumentException("Tenant does not exist.");

            if (dto.IsActive &&
                await _store.HasOverlapAsync(dto.UnitId, dto.StartDateUtc, dto.EndDateUtc, id, ct))
            {
                throw new InvalidOperationException("Unit already has an active overlapping lease.");
            }

            var wasActive = existing.IsActive;
            _mapper.Map(dto, existing);
            existing.IsActive = dto.IsActive;
            existing.UpdatedAtUtc = _timeProvider.GetUtcNow().UtcDateTime;

            if (dto.IsActive)
            {
                existing.TerminatedAtUtc = null;
            }
            else if (wasActive && existing.TerminatedAtUtc is null)
            {
                // Remember when the lease was terminated so rent stops accruing
                // on the tenant portal even though the scheduled end date is unchanged.
                existing.TerminatedAtUtc = existing.UpdatedAtUtc;
            }

            await _audit.AddAsync(
                actor,
                "Updated",
                nameof(Lease),
                existing.Id,
                $"Lease {existing.Id} updated",
                ct);
            await _uow.SaveChangesAsync(ct);

            return ToReadDto(existing);
        }, cancellationToken);

    public Task<LeaseReadDto?> ToggleActiveAsync(
        int id,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<LeaseReadDto?>(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return null;

            var wasActive = existing.IsActive;
            var now = _timeProvider.GetUtcNow().UtcDateTime;

            if (wasActive)
            {
                existing.IsActive = false;
                existing.TerminatedAtUtc ??= now;
            }
            else
            {
                if (await _store.HasOverlapAsync(
                        existing.UnitId,
                        existing.StartDateUtc,
                        existing.EndDateUtc,
                        id,
                        ct))
                {
                    throw new InvalidOperationException("Unit already has an active overlapping lease.");
                }

                existing.IsActive = true;
                existing.TerminatedAtUtc = null;
            }

            existing.UpdatedAtUtc = now;

            await _audit.AddAsync(
                actor,
                wasActive ? "Deactivated" : "Activated",
                nameof(Lease),
                existing.Id,
                $"Lease {existing.Id} {(wasActive ? "deactivated" : "activated")}",
                ct);
            await _uow.SaveChangesAsync(ct);

            return ToReadDto(existing);
        }, cancellationToken);

    public Task<bool> DeleteAsync(
        int id,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return false;

            if (await _store.HasPaymentsAsync(id, ct))
                throw new InvalidOperationException("Cannot delete a lease with payment history.");

            if (await _store.HasAgreementsAsync(id, ct))
                throw new InvalidOperationException("Cannot delete a lease with lease agreements.");

            _store.Remove(existing);
            await _audit.AddAsync(
                actor,
                "Deleted",
                nameof(Lease),
                id,
                $"Lease {id} deleted",
                ct);
            await _uow.SaveChangesAsync(ct);

            return true;
        }, cancellationToken);

    private LeaseReadDto ToReadDto(Lease lease)
    {
        var dto = _mapper.Map<LeaseReadDto>(lease);
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        dto.IsActive = lease.IsActive && lease.StartDateUtc <= now && now < lease.EndDateUtc;
        dto.StoredIsActive = lease.IsActive;
        return dto;
    }
}
