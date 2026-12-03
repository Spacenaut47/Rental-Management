using backend.Repositories.Interfaces;
using backend.Services.Interfaces;

namespace backend.Services.Common;

public static class AuditLogExtensions
{
    public static async Task SaveChangesWithAuditAsync(
        this IUnitOfWork unitOfWork,
        IAuditLogService auditLogService,
        string actor,
        string action,
        string entityName,
        int? entityId = null,
        string? details = null,
        CancellationToken cancellationToken = default)
    {
        await auditLogService.AddAsync(actor, action, entityName, entityId, details, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);
    }
}
