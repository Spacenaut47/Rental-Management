using System.Linq.Expressions;
using AutoMapper;
using AutoMapper.QueryableExtensions;
using backend.Domain.Entities;
using backend.Dtos.Common;
using backend.Dtos.Tenants;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class TenantService : ITenantService
{
    private static readonly Dictionary<string, Expression<Func<Tenant, object>>> SortMap = new()
    {
        ["firstName"] = t => t.FirstName,
        ["lastName"] = t => t.LastName,
        ["email"] = t => t.Email,
        ["createdAt"] = t => t.CreatedAt
    };

    private readonly IUnitOfWork _uow;
    private readonly IMapper _mapper;
    private readonly IAuditLogService _audit;

    public TenantService(IUnitOfWork uow, IMapper mapper, IAuditLogService audit)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
    }

    public async Task<PagedResult<TenantReadDto>> GetAllAsync(
        PagedQuery paging,
        CancellationToken cancellationToken = default, int? knownTotal = null)
    {
        paging.Normalize();
        var query = _uow.GetRepository<Tenant>().Query().AsNoTracking();
        if (paging.Search is not null)
        {
            var search = paging.Search;
            var normalized = search.ToUpperInvariant();
            query = query.Where(t =>
                t.FirstName.Contains(search) ||
                t.LastName.Contains(search) ||
                t.NormalizedEmail.Contains(normalized));
        }

        return await query.ToPagedResultAsync<Tenant, TenantReadDto>(
            paging,
            _mapper.ConfigurationProvider,
            SortMap,
            t => t.CreatedAt,
            t => t.Id,
            cancellationToken: cancellationToken,
            knownTotal: knownTotal);
    }

    public async Task<TenantReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        return await _uow.GetRepository<Tenant>().Query()
            .AsNoTracking()
            .Where(t => t.Id == id)
            .ProjectTo<TenantReadDto>(_mapper.ConfigurationProvider)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<TenantReadDto> CreateAsync(
        TenantCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var normalizedEmail = dto.Email.Trim().ToUpperInvariant();
        var exists = await _uow.GetRepository<Tenant>().Query()
            .AnyAsync(t => t.NormalizedEmail == normalizedEmail, cancellationToken);
        if (exists)
            throw new ArgumentException("A tenant with this email already exists.");

        var entity = _mapper.Map<Tenant>(dto);
        entity.Email = dto.Email.Trim();
        entity.NormalizedEmail = normalizedEmail;
        await _uow.GetRepository<Tenant>().AddAsync(entity, cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);
        await _audit.WriteAsync(
            actor,
            "Created",
            nameof(Tenant),
            entity.Id,
            $"{entity.FirstName} {entity.LastName}",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<TenantReadDto>(entity);
    }

    public async Task<TenantReadDto?> UpdateAsync(
        int id,
        TenantUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var repo = _uow.GetRepository<Tenant>();
        var existing = await repo.GetByIdAsync(id, cancellationToken);
        if (existing is null) return null;

        var normalizedEmail = dto.Email.Trim().ToUpperInvariant();
        if (!string.Equals(existing.NormalizedEmail, normalizedEmail, StringComparison.Ordinal) &&
            await repo.Query().AnyAsync(t => t.NormalizedEmail == normalizedEmail, cancellationToken))
            throw new ArgumentException("A tenant with this email already exists.");

        _mapper.Map(dto, existing);
        existing.Email = dto.Email.Trim();
        existing.NormalizedEmail = normalizedEmail;
        existing.UpdatedAt = DateTime.UtcNow;

        repo.Update(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Updated",
            nameof(Tenant),
            existing.Id,
            $"{existing.FirstName} {existing.LastName}",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<TenantReadDto>(existing);
    }

    public async Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var repo = _uow.GetRepository<Tenant>();
        var existing = await repo.GetByIdAsync(id, cancellationToken);
        if (existing is null) return false;

        var hasLeases = await _uow.GetRepository<Lease>().Query()
            .AnyAsync(l => l.TenantId == id, cancellationToken);
        if (hasLeases) throw new InvalidOperationException("Cannot delete a tenant that is referenced by leases.");

        var hasMaintenance = await _uow.GetRepository<MaintenanceRequest>().Query()
            .AnyAsync(m => m.TenantId == id, cancellationToken);
        if (hasMaintenance) throw new InvalidOperationException("Cannot delete a tenant with maintenance requests.");

        repo.Remove(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Deleted",
            nameof(Tenant),
            id,
            $"{existing.FirstName} {existing.LastName}",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return true;
    }
}
