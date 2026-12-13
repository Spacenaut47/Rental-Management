using AutoMapper;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Tenants;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Services;

public sealed class TenantService : ITenantService
{
    private readonly ITenantStore _store;
    private readonly ITenantQueries _queries;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly IMapper _mapper;
    private readonly TimeProvider _timeProvider;

    public TenantService(
        ITenantStore store,
        ITenantQueries queries,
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

    public Task<PagedResult<TenantReadDto>> GetAllAsync(
        PagedQuery query,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(query, cancellationToken);

    public Task<TenantReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _queries.GetByIdAsync(id, cancellationToken);

    public Task<TenantReadDto> CreateAsync(
        TenantCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var normalizedEmail = dto.Email.Trim().ToUpperInvariant();
            if (await _store.ExistsByNormalizedEmailAsync(normalizedEmail, ct))
                throw new ArgumentException("A tenant with this email already exists.");

            var entity = _mapper.Map<Tenant>(dto);
            entity.Email = dto.Email.Trim();
            entity.NormalizedEmail = normalizedEmail;
            _store.Add(entity);
            await _uow.SaveChangesAsync(ct);

            await _audit.AddAsync(
                actor,
                "Created",
                nameof(Tenant),
                entity.Id,
                $"{entity.FirstName} {entity.LastName}",
                ct);
            await _uow.SaveChangesAsync(ct);

            return _mapper.Map<TenantReadDto>(entity);
        }, cancellationToken);

    public Task<TenantReadDto?> UpdateAsync(
        int id,
        TenantUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<TenantReadDto?>(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return null;

            var normalizedEmail = dto.Email.Trim().ToUpperInvariant();
            if (!string.Equals(existing.NormalizedEmail, normalizedEmail, StringComparison.Ordinal) &&
                await _store.ExistsByNormalizedEmailAsync(normalizedEmail, ct))
            {
                throw new ArgumentException("A tenant with this email already exists.");
            }

            _mapper.Map(dto, existing);
            existing.Email = dto.Email.Trim();
            existing.NormalizedEmail = normalizedEmail;
            existing.UpdatedAt = _timeProvider.GetUtcNow().UtcDateTime;

            await _audit.AddAsync(
                actor,
                "Updated",
                nameof(Tenant),
                existing.Id,
                $"{existing.FirstName} {existing.LastName}",
                ct);
            await _uow.SaveChangesAsync(ct);

            return _mapper.Map<TenantReadDto>(existing);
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
                throw new InvalidOperationException("Cannot delete a tenant that is referenced by leases.");

            if (await _store.HasMaintenanceRequestsAsync(id, ct))
                throw new InvalidOperationException("Cannot delete a tenant with maintenance requests.");

            _store.Remove(existing);
            await _audit.AddAsync(
                actor,
                "Deleted",
                nameof(Tenant),
                id,
                $"{existing.FirstName} {existing.LastName}",
                ct);
            await _uow.SaveChangesAsync(ct);

            return true;
        }, cancellationToken);
}
