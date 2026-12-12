using System.Linq.Expressions;
using AutoMapper;
using AutoMapper.QueryableExtensions;
using backend.Domain.Entities;
using backend.Dtos.Common;
using backend.Dtos.Units;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class UnitService : IUnitService
{
    private static readonly Dictionary<string, Expression<Func<Unit, object>>> SortMap = new()
    {
        ["unitNumber"] = u => u.UnitNumber,
        ["rent"] = u => u.Rent,
        ["id"] = u => u.Id
    };

    private readonly IUnitOfWork _uow;
    private readonly IMapper _mapper;
    private readonly IAuditLogService _audit;

    public UnitService(IUnitOfWork uow, IMapper mapper, IAuditLogService audit)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
    }

    public async Task<PagedResult<UnitReadDto>> GetAllAsync(
        PagedQuery paging,
        int? propertyId = null,
        CancellationToken cancellationToken = default, int? knownTotal = null)
    {
        paging.Normalize();
        var query = _uow.Units.Query().AsNoTracking();
        if (propertyId.HasValue) query = query.Where(u => u.PropertyId == propertyId.Value);
        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(u => u.UnitNumber.Contains(search));
        }

        return await query.ToPagedResultAsync<Unit, UnitReadDto>(
            paging,
            _mapper.ConfigurationProvider,
            SortMap,
            u => u.Id,
            u => u.Id,
            cancellationToken: cancellationToken,
            knownTotal: knownTotal);
    }

    public async Task<UnitReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        return await _uow.Units.Query()
            .AsNoTracking()
            .Where(u => u.Id == id)
            .ProjectTo<UnitReadDto>(_mapper.ConfigurationProvider)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<UnitReadDto> CreateAsync(
        UnitCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var propExists = await _uow.Properties.Query().AnyAsync(p => p.Id == dto.PropertyId, cancellationToken);
        if (!propExists) throw new ArgumentException("Property does not exist.");

        var entity = _mapper.Map<Unit>(dto);
        await _uow.Units.AddAsync(entity, cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);
        await _audit.WriteAsync(
            actor,
            "Created",
            nameof(Unit),
            entity.Id,
            $"Unit {entity.UnitNumber} @ Property {entity.PropertyId}",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        var dtoResult = _mapper.Map<UnitReadDto>(entity);
        dtoResult.IsOccupied = false;
        return dtoResult;
    }

    public async Task<UnitReadDto?> UpdateAsync(
        int id,
        UnitUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var now = DateTime.UtcNow;
        var existingWithOccupancy = await _uow.Units.Query()
            .AsTracking()
            .Where(u => u.Id == id)
            .Select(u => new
            {
                Unit = u,
                IsOccupied = u.Leases.Any(l =>
                    l.IsActive &&
                    l.StartDateUtc <= now &&
                    l.EndDateUtc > now)
            })
            .FirstOrDefaultAsync(cancellationToken);
        if (existingWithOccupancy is null) return null;
        var existing = existingWithOccupancy.Unit;

        if (dto.PropertyId != existing.PropertyId)
        {
            var propExists = await _uow.Properties.Query().AnyAsync(p => p.Id == dto.PropertyId, cancellationToken);
            if (!propExists) throw new ArgumentException("Property does not exist.");

            var hasLeases = await _uow.GetRepository<Lease>().Query().AnyAsync(l => l.UnitId == id, cancellationToken);
            var hasMaintenance = await _uow.GetRepository<MaintenanceRequest>().Query()
                .AnyAsync(m => m.UnitId == id, cancellationToken);
            if (hasLeases || hasMaintenance)
                throw new InvalidOperationException("Cannot move a unit that is referenced by leases or maintenance requests.");
        }

        _mapper.Map(dto, existing);
        _uow.Units.Update(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Updated",
            nameof(Unit),
            existing.Id,
            $"Unit {existing.UnitNumber} updated",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        var dtoResult = _mapper.Map<UnitReadDto>(existing);
        dtoResult.IsOccupied = existingWithOccupancy.IsOccupied;
        return dtoResult;
    }

    public async Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var existing = await _uow.Units.GetByIdAsync(id, cancellationToken);
        if (existing is null) return false;

        var hasLeases = await _uow.GetRepository<Lease>().Query().AnyAsync(l => l.UnitId == id, cancellationToken);
        if (hasLeases) throw new InvalidOperationException("Cannot delete a unit that is referenced by leases.");

        var hasMaintenance = await _uow.GetRepository<MaintenanceRequest>().Query()
            .AnyAsync(m => m.UnitId == id, cancellationToken);
        if (hasMaintenance) throw new InvalidOperationException("Cannot delete a unit with maintenance requests.");

        _uow.Units.Remove(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Deleted",
            nameof(Unit),
            id,
            $"Unit {existing.UnitNumber} deleted",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return true;
    }
}
