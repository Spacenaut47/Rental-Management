using backend.Dtos.Audit;
using backend.Dtos.Common;

namespace backend.Services.Interfaces;

public interface IAuditLogService
{
    Task<PagedResult<AuditLogReadDto>> GetPagedAsync(PagedQuery paging, string? entity = null);
    Task WriteAsync(string actor, string action, string entityName, int? entityId = null, string? details = null);
}
