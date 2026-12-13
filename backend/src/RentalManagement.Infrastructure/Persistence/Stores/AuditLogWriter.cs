using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class AuditLogWriter : IAuditLogWriter
{
    private readonly AppDbContext _db;

    public AuditLogWriter(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task AddAsync(
        string actor,
        string action,
        string entityName,
        int? entityId = null,
        string? details = null,
        CancellationToken cancellationToken = default)
    {
        _db.AuditLogs.Add(new AuditLog
        {
            Actor = actor,
            Action = action,
            EntityName = entityName,
            EntityId = entityId,
            Details = details
        });

        return Task.CompletedTask;
    }
}
