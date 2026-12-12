using System.Linq.Expressions;
using AutoMapper;
using AutoMapper.QueryableExtensions;
using backend.Domain.Entities;
using backend.Dtos.Common;
using backend.Dtos.Leases;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class LeaseService : ILeaseService
{
    private static readonly Dictionary<string, Expression<Func<Lease, object>>> SortMap = new()
    {
        ["startDateUtc"] = l => l.StartDateUtc,
        ["endDateUtc"] = l => l.EndDateUtc,
        ["monthlyRent"] = l => l.MonthlyRent,
        ["createdAtUtc"] = l => l.CreatedAtUtc
    };

    private readonly IUnitOfWork _uow;
    private readonly IMapper _mapper;
    private readonly IAuditLogService _audit;

    public LeaseService(IUnitOfWork uow, IMapper mapper, IAuditLogService audit)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
    }

    public async Task<PagedResult<LeaseReadDto>> GetAllAsync(
        PagedQuery paging,
        int? unitId = null,
        int? tenantId = null,
        bool? active = null,
        CancellationToken cancellationToken = default, int? knownTotal = null)
    {
        paging.Normalize();
        var query = _uow.GetRepository<Lease>().Query().AsNoTracking();
        if (unitId.HasValue) query = query.Where(l => l.UnitId == unitId.Value);
        if (tenantId.HasValue) query = query.Where(l => l.TenantId == tenantId.Value);

        if (active.HasValue)
        {
            var now = DateTime.UtcNow;
            query = active.Value
                ? query.Where(l => l.IsActive && l.StartDateUtc <= now && now < l.EndDateUtc)
                : query.Where(l => !l.IsActive || l.StartDateUtc > now || now >= l.EndDateUtc);
        }

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(l =>
                l.Tenant!.FirstName.Contains(search) ||
                l.Tenant!.LastName.Contains(search) ||
                l.Tenant!.Email.Contains(search) ||
                l.Unit!.UnitNumber.Contains(search));
        }

        return await query.ToPagedResultAsync<Lease, LeaseReadDto>(
            paging,
            _mapper.ConfigurationProvider,
            SortMap,
            l => l.CreatedAtUtc,
            l => l.Id,
            cancellationToken: cancellationToken,
            knownTotal: knownTotal);
    }

    public async Task<LeaseReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var q = _uow.GetRepository<Lease>().Query().AsNoTracking().Where(l => l.Id == id);
        return await q.ProjectTo<LeaseReadDto>(_mapper.ConfigurationProvider).FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<LeaseReadDto> CreateAsync(
        LeaseCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        if (dto.StartDateUtc >= dto.EndDateUtc)
            throw new ArgumentException("Start date must be before end date.");

        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var unitExists = await _uow.GetRepository<Unit>().Query().AnyAsync(u => u.Id == dto.UnitId, cancellationToken);
        if (!unitExists) throw new ArgumentException("Unit does not exist.");

        var tenantExists = await _uow.GetRepository<Tenant>().Query().AnyAsync(t => t.Id == dto.TenantId, cancellationToken);
        if (!tenantExists) throw new ArgumentException("Tenant does not exist.");

        var overlap = await _uow.GetRepository<Lease>().Query().AnyAsync(l =>
            l.UnitId == dto.UnitId &&
            l.IsActive &&
            l.StartDateUtc < dto.EndDateUtc &&
            dto.StartDateUtc < l.EndDateUtc,
            cancellationToken);
        if (overlap) throw new InvalidOperationException("Unit already has an active overlapping lease.");

        var entity = _mapper.Map<Lease>(dto);
        entity.IsActive = true;

        await _uow.GetRepository<Lease>().AddAsync(entity, cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);
        await _audit.WriteAsync(
            actor,
            "Created",
            nameof(Lease),
            entity.Id,
            $"Lease for Unit {entity.UnitId} to Tenant {entity.TenantId}",
            cancellationToken);
        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<LeaseReadDto>(entity);
    }

    public async Task<LeaseReadDto?> UpdateAsync(
        int id,
        LeaseUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var repo = _uow.GetRepository<Lease>();
        var existing = await repo.GetByIdAsync(id, cancellationToken);
        if (existing is null) return null;

        if (dto.StartDateUtc >= dto.EndDateUtc)
            throw new ArgumentException("Start date must be before end date.");

        if ((dto.UnitId != existing.UnitId || dto.TenantId != existing.TenantId) &&
            await _uow.GetRepository<Payment>().Query().AnyAsync(p => p.LeaseId == id, cancellationToken))
            throw new InvalidOperationException("Cannot change the unit or tenant on a lease with payment history.");

        var unitExists = await _uow.GetRepository<Unit>().Query().AnyAsync(u => u.Id == dto.UnitId, cancellationToken);
        if (!unitExists) throw new ArgumentException("Unit does not exist.");

        var tenantExists = await _uow.GetRepository<Tenant>().Query().AnyAsync(t => t.Id == dto.TenantId, cancellationToken);
        if (!tenantExists) throw new ArgumentException("Tenant does not exist.");

        if (dto.IsActive)
        {
            var overlap = await repo.Query().AnyAsync(l =>
                l.Id != id &&
                l.UnitId == dto.UnitId &&
                l.IsActive &&
                l.StartDateUtc < dto.EndDateUtc &&
                dto.StartDateUtc < l.EndDateUtc,
                cancellationToken);
            if (overlap) throw new InvalidOperationException("Unit already has an active overlapping lease.");
        }

        var wasActive = existing.IsActive;
        _mapper.Map(dto, existing);
        existing.IsActive = dto.IsActive;
        existing.UpdatedAtUtc = DateTime.UtcNow;
        if (dto.IsActive)
        {
            existing.TerminatedAtUtc = null;
        }
        else if (wasActive && existing.TerminatedAtUtc is null)
        {
            // Remember when the lease was terminated so rent stops accruing on
            // the tenant portal even though the scheduled end date is unchanged.
            existing.TerminatedAtUtc = existing.UpdatedAtUtc;
        }

        repo.Update(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Updated",
            nameof(Lease),
            existing.Id,
            $"Lease {existing.Id} updated",
            cancellationToken);
        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<LeaseReadDto>(existing);
    }

    public async Task<LeaseReadDto?> ToggleActiveAsync(
        int id,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var repo = _uow.GetRepository<Lease>();
        var existing = await repo.GetByIdAsync(id, cancellationToken);
        if (existing is null) return null;

        var wasActive = existing.IsActive;
        var now = DateTime.UtcNow;

        if (wasActive)
        {
            existing.IsActive = false;
            if (existing.TerminatedAtUtc is null)
                existing.TerminatedAtUtc = now;
        }
        else
        {
            var overlap = await repo.Query().AnyAsync(l =>
                l.Id != id &&
                l.UnitId == existing.UnitId &&
                l.IsActive &&
                l.StartDateUtc < existing.EndDateUtc &&
                existing.StartDateUtc < l.EndDateUtc,
                cancellationToken);
            if (overlap)
                throw new InvalidOperationException("Unit already has an active overlapping lease.");

            existing.IsActive = true;
            existing.TerminatedAtUtc = null;
        }

        existing.UpdatedAtUtc = now;
        repo.Update(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            wasActive ? "Deactivated" : "Activated",
            nameof(Lease),
            existing.Id,
            $"Lease {existing.Id} {(wasActive ? "deactivated" : "activated")}",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<LeaseReadDto>(existing);
    }

    public async Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var repo = _uow.GetRepository<Lease>();
        var existing = await repo.GetByIdAsync(id, cancellationToken);
        if (existing is null) return false;

        var hasPayments = await _uow.GetRepository<Payment>().Query().AnyAsync(p => p.LeaseId == id, cancellationToken);
        if (hasPayments) throw new InvalidOperationException("Cannot delete a lease with payment history.");

        repo.Remove(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Deleted",
            nameof(Lease),
            id,
            $"Lease {id} deleted",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return true;
    }
}
