using AutoMapper;
using RentalManagement.Application.Common;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Services;

public sealed class MaintenanceService : IMaintenanceService
{
    private readonly IMaintenanceStore _store;
    private readonly IMaintenanceQueries _queries;
    private readonly IPropertyStore _properties;
    private readonly IUnitStore _units;
    private readonly ITenantStore _tenants;
    private readonly ILeaseStore _leases;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly IMapper _mapper;
    private readonly TimeProvider _timeProvider;

    public MaintenanceService(
        IMaintenanceStore store,
        IMaintenanceQueries queries,
        IPropertyStore properties,
        IUnitStore units,
        ITenantStore tenants,
        ILeaseStore leases,
        IUnitOfWork uow,
        IAuditLogWriter audit,
        IMapper mapper,
        TimeProvider timeProvider)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _properties = properties ?? throw new ArgumentNullException(nameof(properties));
        _units = units ?? throw new ArgumentNullException(nameof(units));
        _tenants = tenants ?? throw new ArgumentNullException(nameof(tenants));
        _leases = leases ?? throw new ArgumentNullException(nameof(leases));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public Task<PagedResult<MaintenanceReadDto>> GetAsync(
        PagedQuery query,
        int? propertyId = null,
        int? unitId = null,
        int? tenantId = null,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(query, propertyId, unitId, tenantId, cancellationToken);

    public Task<MaintenanceReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _queries.GetByIdAsync(id, cancellationToken);

    public Task<MaintenanceReadDto> CreateAsync(
        MaintenanceCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            if (!await _properties.ExistsAsync(dto.PropertyId, ct))
                throw new ArgumentException("Property does not exist.");

            if (dto.UnitId.HasValue)
            {
                var unit = await _units.GetByIdAsync(dto.UnitId.Value, ct);
                if (unit is null) throw new ArgumentException("Unit does not exist.");
                if (unit.PropertyId != dto.PropertyId)
                    throw new ArgumentException("Unit does not belong to the specified property.");
            }

            if (dto.TenantId.HasValue)
            {
                if (!await _tenants.ExistsAsync(dto.TenantId.Value, ct))
                    throw new ArgumentException("Tenant does not exist.");

                if (dto.UnitId.HasValue &&
                    !await _leases.HasActiveLeaseForTenantUnitAsync(
                        dto.TenantId.Value,
                        dto.UnitId.Value,
                        _timeProvider.GetUtcNow().UtcDateTime,
                        ct))
                {
                    throw new ArgumentException("Tenant is not associated with the specified unit.");
                }
            }

            var entity = _mapper.Map<MaintenanceRequest>(dto);
            _store.Add(entity);
            await _uow.SaveChangesAsync(ct);

            await _audit.AddAsync(
                actor,
                "Created",
                nameof(MaintenanceRequest),
                entity.Id,
                entity.Title,
                ct);
            await _uow.SaveChangesAsync(ct);

            return _mapper.Map<MaintenanceReadDto>(entity);
        }, cancellationToken);

    public Task<MaintenanceReadDto?> UpdateAsync(
        int id,
        MaintenanceUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<MaintenanceReadDto?>(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return null;

            if (dto.UpdatedAtUtc != existing.UpdatedAtUtc)
                throw new InvalidOperationException(
                    "Maintenance request was modified by another user. Refresh and try again.");

            if (existing.Status == MaintenanceStatus.Closed && dto.Status != MaintenanceStatus.Closed)
                throw new InvalidOperationException("Closed maintenance requests cannot be reopened.");

            _mapper.Map(dto, existing);
            existing.UpdatedAtUtc = _timeProvider.GetUtcNow().UtcDateTime;

            await _audit.AddAsync(
                actor,
                "Updated",
                nameof(MaintenanceRequest),
                id,
                existing.Title,
                ct);
            await _uow.SaveChangesAsync(ct);

            return _mapper.Map<MaintenanceReadDto>(existing);
        }, cancellationToken);

    public Task<bool> DeleteAsync(
        int id,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return false;

            _store.Remove(existing);
            await _audit.AddAsync(
                actor,
                "Deleted",
                nameof(MaintenanceRequest),
                id,
                existing.Title,
                ct);
            await _uow.SaveChangesAsync(ct);

            return true;
        }, cancellationToken);

    public Task<IReadOnlyList<MaintenanceAttachmentDto>> GetAttachmentsAsync(
        int maintenanceRequestId,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInReadTransactionAsync<IReadOnlyList<MaintenanceAttachmentDto>>(async ct =>
        {
            if (await _store.GetByIdAsync(maintenanceRequestId, ct) is null)
                return [];

            var attachments = await _store.GetAttachmentsAsync(maintenanceRequestId, ct);
            return attachments.Select(_mapper.Map<MaintenanceAttachmentDto>).ToList();
        }, cancellationToken);

    public Task<MaintenanceAttachmentDto?> UploadAttachmentAsync(
        int maintenanceRequestId,
        MaintenanceAttachmentUploadDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<MaintenanceAttachmentDto?>(async ct =>
        {
            if (await _store.GetByIdAsync(maintenanceRequestId, ct) is null)
                return null;

            var contentType = MaintenanceAttachmentRules.Validate(dto);

            var existing = await _store.CountAttachmentsAsync(maintenanceRequestId, ct);
            if (existing >= MaintenanceAttachmentRules.MaxAttachmentsPerRequest)
                throw new ArgumentException(
                    $"A maintenance request can have at most {MaintenanceAttachmentRules.MaxAttachmentsPerRequest} photos.");

            var attachment = new MaintenanceAttachment
            {
                MaintenanceRequestId = maintenanceRequestId,
                FileName = MaintenanceAttachmentRules.NormalizeFileName(dto.FileName),
                ContentType = contentType,
                SizeBytes = dto.Content.Length,
                Content = dto.Content,
                UploadedBy = actor,
                CreatedAtUtc = _timeProvider.GetUtcNow().UtcDateTime
            };

            _store.AddAttachment(attachment);
            await _uow.SaveChangesAsync(ct);

            await _audit.AddAsync(
                actor,
                "AttachmentAdded",
                nameof(MaintenanceRequest),
                maintenanceRequestId,
                attachment.FileName,
                ct);
            await _uow.SaveChangesAsync(ct);

            return _mapper.Map<MaintenanceAttachmentDto>(attachment);
        }, cancellationToken);

    public Task<MaintenanceAttachmentContentDto?> GetAttachmentContentAsync(
        int maintenanceRequestId,
        int attachmentId,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInReadTransactionAsync<MaintenanceAttachmentContentDto?>(async ct =>
        {
            var attachment = await _store.GetAttachmentAsync(
                maintenanceRequestId, attachmentId, ct);
            return attachment is null
                ? null
                : new MaintenanceAttachmentContentDto
                {
                    Content = attachment.Content,
                    ContentType = attachment.ContentType,
                    FileName = attachment.FileName
                };
        }, cancellationToken);

    public Task<bool> DeleteAttachmentAsync(
        int maintenanceRequestId,
        int attachmentId,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var attachment = await _store.GetAttachmentAsync(
                maintenanceRequestId, attachmentId, ct);
            if (attachment is null) return false;

            _store.RemoveAttachment(attachment);
            await _audit.AddAsync(
                actor,
                "AttachmentDeleted",
                nameof(MaintenanceRequest),
                maintenanceRequestId,
                attachment.FileName,
                ct);
            await _uow.SaveChangesAsync(ct);
            return true;
        }, cancellationToken);
}
