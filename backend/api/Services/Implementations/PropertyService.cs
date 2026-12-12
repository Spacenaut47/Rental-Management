using System.Linq.Expressions;
using AutoMapper;
using AutoMapper.QueryableExtensions;
using backend.Domain.Entities;
using backend.Dtos.Common;
using backend.Dtos.Properties;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class PropertyService : IPropertyService
{
    private static readonly Dictionary<string, Expression<Func<Property, object>>> SortMap = new()
    {
        ["name"] = p => p.Name,
        ["city"] = p => p.City,
        ["createdAt"] = p => p.CreatedAt
    };

    private readonly IUnitOfWork _uow;
    private readonly IMapper _mapper;
    private readonly IAuditLogService _audit;

    public PropertyService(IUnitOfWork uow, IMapper mapper, IAuditLogService audit)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
    }

    public async Task<PagedResult<PropertyReadDto>> GetAllAsync(
        PagedQuery paging,
        CancellationToken cancellationToken = default, int? knownTotal = null)
    {
        paging.Normalize();
        var query = _uow.Properties.Query().AsNoTracking();
        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(p =>
                p.Name.Contains(search) ||
                p.AddressLine1.Contains(search) ||
                p.City.Contains(search) ||
                p.State.Contains(search) ||
                p.Country.Contains(search));
        }

        return await query.ToPagedResultAsync<Property, PropertyReadDto>(
            paging,
            _mapper.ConfigurationProvider,
            SortMap,
            p => p.CreatedAt,
            p => p.Id,
            cancellationToken: cancellationToken,
            knownTotal: knownTotal);
    }

    public async Task<PropertyReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        return await _uow.Properties
            .Query()
            .AsNoTracking()
            .Where(p => p.Id == id)
            .ProjectTo<PropertyReadDto>(_mapper.ConfigurationProvider)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<PropertyReadDto> CreateAsync(
        PropertyCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var entity = _mapper.Map<Property>(dto);
        await _uow.Properties.AddAsync(entity, cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);
        await _audit.WriteAsync(
            actor,
            "Created",
            nameof(Property),
            entity.Id,
            $"Property {entity.Name} ({entity.City}, {entity.State})",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<PropertyReadDto>(entity);
    }

    public async Task<PropertyReadDto?> UpdateAsync(
        int id,
        PropertyUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var existing = await _uow.Properties.GetByIdAsync(id, cancellationToken);
        if (existing is null) return null;

        _mapper.Map(dto, existing);
        existing.UpdatedAt = DateTime.UtcNow;

        _uow.Properties.Update(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Updated",
            nameof(Property),
            existing.Id,
            $"Property {existing.Name} ({existing.City}, {existing.State}) updated",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<PropertyReadDto>(existing);
    }

    public async Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var existing = await _uow.Properties.GetByIdAsync(id, cancellationToken);
        if (existing is null) return false;

        var hasUnits = await _uow.Units.Query().AnyAsync(u => u.PropertyId == id, cancellationToken);
        if (hasUnits)
            throw new InvalidOperationException("Cannot delete a property that still has units.");

        var hasMaintenance = await _uow.GetRepository<MaintenanceRequest>().Query()
            .AnyAsync(m => m.PropertyId == id, cancellationToken);
        if (hasMaintenance)
            throw new InvalidOperationException("Cannot delete a property with maintenance requests.");

        _uow.Properties.Remove(existing);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Deleted",
            nameof(Property),
            id,
            $"Property {existing.Name} deleted",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return true;
    }
}
