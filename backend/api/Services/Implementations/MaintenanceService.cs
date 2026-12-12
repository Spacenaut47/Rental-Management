using System.Linq.Expressions;
using AutoMapper;
using AutoMapper.QueryableExtensions;
using backend.Domain.Entities;
using backend.Domain.Enums;
using backend.Dtos.Common;
using backend.Dtos.Maintenance;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class MaintenanceService : IMaintenanceService
{
    private static readonly Dictionary<string, Expression<Func<MaintenanceRequest, object>>> SortMap = new()
    {
        ["title"] = m => m.Title,
        ["priority"] = m => m.Priority,
        ["status"] = m => m.Status,
        ["createdAtUtc"] = m => m.CreatedAtUtc
    };

    private readonly IUnitOfWork _uow;
    private readonly IMapper _mapper;
    private readonly IAuditLogService _audit;

    public MaintenanceService(IUnitOfWork uow, IMapper mapper, IAuditLogService audit)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
    }

    public async Task<PagedResult<MaintenanceReadDto>> GetAsync(
        PagedQuery paging,
        int? propertyId = null,
        int? unitId = null,
        int? tenantId = null,
        CancellationToken cancellationToken = default, int? knownTotal = null)
    {
        paging.Normalize();
        var query = _uow.GetRepository<MaintenanceRequest>().Query().AsNoTracking();
        if (propertyId.HasValue) query = query.Where(m => m.PropertyId == propertyId.Value);
        if (unitId.HasValue) query = query.Where(m => m.UnitId == unitId.Value);
        if (tenantId.HasValue) query = query.Where(m => m.TenantId == tenantId.Value);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(m =>
                m.Title.Contains(search) ||
                m.Description != null && m.Description.Contains(search));
        }

        return await query.ToPagedResultAsync<MaintenanceRequest, MaintenanceReadDto>(
            paging,
            _mapper.ConfigurationProvider,
            SortMap,
            m => m.CreatedAtUtc,
            m => m.Id,
            cancellationToken: cancellationToken,
            knownTotal: knownTotal);
    }

    public async Task<MaintenanceReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var q = _uow.GetRepository<MaintenanceRequest>().Query()
            .AsNoTracking()
            .Where(m => m.Id == id);

        return await q.ProjectTo<MaintenanceReadDto>(_mapper.ConfigurationProvider)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<MaintenanceReadDto> CreateAsync(
        MaintenanceCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var propertyExists = await _uow.GetRepository<Property>().Query()
            .AnyAsync(p => p.Id == dto.PropertyId, cancellationToken);
        if (!propertyExists)
            throw new ArgumentException("Property does not exist.");
        if (dto.UnitId.HasValue)
        {
            var unit = await _uow.GetRepository<Unit>().Query()
                .FirstOrDefaultAsync(u => u.Id == dto.UnitId.Value, cancellationToken);
            if (unit is null) throw new ArgumentException("Unit does not exist.");
            if (unit.PropertyId != dto.PropertyId) throw new ArgumentException("Unit does not belong to the specified property.");
        }
        if (dto.TenantId.HasValue)
        {
            var tenantExists = await _uow.GetRepository<Tenant>().Query()
                .AnyAsync(t => t.Id == dto.TenantId.Value, cancellationToken);
            if (!tenantExists)
                throw new ArgumentException("Tenant does not exist.");

            if (dto.UnitId.HasValue)
            {
                var now = DateTime.UtcNow;
                var linked = await _uow.GetRepository<Lease>().Query()
                    .AnyAsync(l =>
                        l.TenantId == dto.TenantId.Value &&
                        l.UnitId == dto.UnitId.Value &&
                        l.IsActive &&
                        l.StartDateUtc <= now &&
                        l.EndDateUtc > now,
                        cancellationToken);
                if (!linked)
                    throw new ArgumentException("Tenant is not associated with the specified unit.");
            }
        }

        var entity = _mapper.Map<MaintenanceRequest>(dto);
        await _uow.GetRepository<MaintenanceRequest>().AddAsync(entity, cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);
        await _audit.WriteAsync(
            actor,
            "Created",
            nameof(MaintenanceRequest),
            entity.Id,
            entity.Title,
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<MaintenanceReadDto>(entity);
    }

    public async Task<MaintenanceReadDto?> UpdateAsync(
        int id,
        MaintenanceUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var repo = _uow.GetRepository<MaintenanceRequest>();
        var existing = await repo.GetByIdAsync(id, cancellationToken);
        if (existing is null) return null;

        if (existing.Status == MaintenanceStatus.Closed && dto.Status != MaintenanceStatus.Closed)
            throw new InvalidOperationException("Closed maintenance requests cannot be reopened.");

        _mapper.Map(dto, existing);
        existing.UpdatedAtUtc = DateTime.UtcNow;

        repo.Update(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Updated",
            nameof(MaintenanceRequest),
            id,
            existing.Title,
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<MaintenanceReadDto>(existing);
    }

    public async Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var repo = _uow.GetRepository<MaintenanceRequest>();
        var existing = await repo.GetByIdAsync(id, cancellationToken);
        if (existing is null) return false;

        repo.Remove(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Deleted",
            nameof(MaintenanceRequest),
            id,
            existing.Title,
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return true;
    }
}
