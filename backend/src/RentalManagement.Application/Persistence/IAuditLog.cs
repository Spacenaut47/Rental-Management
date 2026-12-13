using RentalManagement.Application.Dtos.Audit;
using RentalManagement.Application.Dtos.Common;

namespace RentalManagement.Application.Persistence;

public interface IAuditLogWriter
{
    /// <summary>Stages an audit entry; the caller owns the save/transaction.</summary>
    Task AddAsync(
        string actor,
        string action,
        string entityName,
        int? entityId = null,
        string? details = null,
        CancellationToken cancellationToken = default);
}

public interface IAuditLogReader
{
    Task<PagedResult<AuditLogReadDto>> GetPagedAsync(
        PagedQuery paging,
        string? entity = null,
        CancellationToken cancellationToken = default);
}
