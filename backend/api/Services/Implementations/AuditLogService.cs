using System.Linq.Expressions;
using AutoMapper;
using backend.Domain.Entities;
using backend.Dtos.Audit;
using backend.Dtos.Common;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class AuditLogService : IAuditLogService
{
    private static readonly Dictionary<string, Expression<Func<AuditLog, object>>> SortMap = new()
    {
        ["actor"] = a => a.Actor,
        ["action"] = a => a.Action,
        ["entityName"] = a => a.EntityName,
        ["atUtc"] = a => a.AtUtc
    };

    private readonly IUnitOfWork _uow;
    private readonly IMapper _mapper;

    public AuditLogService(IUnitOfWork uow, IMapper mapper)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
    }

    public async Task<PagedResult<AuditLogReadDto>> GetPagedAsync(
        PagedQuery paging,
        string? entity = null,
        CancellationToken cancellationToken = default, int? knownTotal = null)
    {
        paging.Normalize();
        var query = _uow.GetRepository<AuditLog>().Query().AsNoTracking();
        if (!string.IsNullOrWhiteSpace(entity)) query = query.Where(a => a.EntityName == entity.Trim());

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(a =>
                a.Actor.Contains(search) ||
                a.Action.Contains(search) ||
                a.EntityName.Contains(search) ||
                a.Details != null && a.Details.Contains(search));
        }

        return await query.ToPagedResultAsync<AuditLog, AuditLogReadDto>(
            paging,
            _mapper.ConfigurationProvider,
            SortMap,
            a => a.AtUtc,
            a => a.Id,
            cancellationToken: cancellationToken,
            knownTotal: knownTotal);
    }

    public async Task AddAsync(
        string actor,
        string action,
        string entityName,
        int? entityId = null,
        string? details = null,
        CancellationToken cancellationToken = default)
    {
        var auditLog = new AuditLog
        {
            Actor = actor,
            Action = action,
            EntityName = entityName,
            EntityId = entityId,
            Details = details
        };

        await _uow.GetRepository<AuditLog>().AddAsync(auditLog, cancellationToken);
    }

    public async Task WriteAsync(
        string actor,
        string action,
        string entityName,
        int? entityId = null,
        string? details = null,
        CancellationToken cancellationToken = default)
    {
        await AddAsync(actor, action, entityName, entityId, details, cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);
    }
}
