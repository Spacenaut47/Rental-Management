using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class MaintenanceStore : IMaintenanceStore
{
    private readonly AppDbContext _db;

    public MaintenanceStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<MaintenanceRequest?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.FirstOrDefaultAsync(m => m.Id == id, cancellationToken);

    public Task<bool> HasForPropertyAsync(
        int propertyId,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.AnyAsync(m => m.PropertyId == propertyId, cancellationToken);

    public Task<bool> HasForUnitAsync(int unitId, CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.AnyAsync(m => m.UnitId == unitId, cancellationToken);

    public Task<bool> HasForTenantAsync(int tenantId, CancellationToken cancellationToken = default)
        => _db.MaintenanceRequests.AnyAsync(m => m.TenantId == tenantId, cancellationToken);

    public void Add(MaintenanceRequest request) => _db.MaintenanceRequests.Add(request);

    public void Remove(MaintenanceRequest request) => _db.MaintenanceRequests.Remove(request);

    public async Task<IReadOnlyList<MaintenanceAttachmentDto>> GetAttachmentsAsync(
        int maintenanceRequestId,
        CancellationToken cancellationToken = default)
        => await _db.MaintenanceAttachments
            .AsNoTracking()
            .Where(a => a.MaintenanceRequestId == maintenanceRequestId)
            .OrderBy(a => a.CreatedAtUtc)
            .ThenBy(a => a.Id)
            .Select(a => new MaintenanceAttachmentDto
            {
                Id = a.Id,
                MaintenanceRequestId = a.MaintenanceRequestId,
                FileName = a.FileName,
                ContentType = a.ContentType,
                SizeBytes = a.SizeBytes,
                UploadedBy = a.UploadedBy,
                CreatedAtUtc = a.CreatedAtUtc
            })
            .ToListAsync(cancellationToken);

    public Task<MaintenanceAttachment?> GetAttachmentContentAsync(
        int maintenanceRequestId,
        int attachmentId,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceAttachments
            .AsNoTracking()
            .FirstOrDefaultAsync(
                a => a.Id == attachmentId && a.MaintenanceRequestId == maintenanceRequestId,
                cancellationToken);

    public Task<MaintenanceAttachment?> GetAttachmentAsync(
        int maintenanceRequestId,
        int attachmentId,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceAttachments.FirstOrDefaultAsync(
            a => a.Id == attachmentId && a.MaintenanceRequestId == maintenanceRequestId,
            cancellationToken);

    public Task<int> CountAttachmentsAsync(
        int maintenanceRequestId,
        CancellationToken cancellationToken = default)
        => _db.MaintenanceAttachments.CountAsync(
            a => a.MaintenanceRequestId == maintenanceRequestId,
            cancellationToken);

    public void AddAttachment(MaintenanceAttachment attachment)
        => _db.MaintenanceAttachments.Add(attachment);

    public void RemoveAttachment(MaintenanceAttachment attachment)
        => _db.MaintenanceAttachments.Remove(attachment);
}
