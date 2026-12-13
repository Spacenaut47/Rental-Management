using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.TenantPortal;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Services;

public sealed class TenantPortalService : ITenantPortalService
{
    private readonly IUserStore _users;
    private readonly ITenantStore _tenants;
    private readonly ILeaseStore _leases;
    private readonly IUnitStore _units;
    private readonly IMaintenanceStore _maintenance;
    private readonly ITenantPortalQueries _queries;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly TimeProvider _timeProvider;

    public TenantPortalService(
        IUserStore users,
        ITenantStore tenants,
        ILeaseStore leases,
        IUnitStore units,
        IMaintenanceStore maintenance,
        ITenantPortalQueries queries,
        IUnitOfWork uow,
        IAuditLogWriter audit,
        TimeProvider timeProvider)
    {
        _users = users ?? throw new ArgumentNullException(nameof(users));
        _tenants = tenants ?? throw new ArgumentNullException(nameof(tenants));
        _leases = leases ?? throw new ArgumentNullException(nameof(leases));
        _units = units ?? throw new ArgumentNullException(nameof(units));
        _maintenance = maintenance ?? throw new ArgumentNullException(nameof(maintenance));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public async Task<TenantPortalProfileDto> GetProfileAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var (user, tenant) = await ResolveUserAndTenantAsync(userId, cancellationToken);
        return MapProfile(user, tenant);
    }

    public Task<TenantPortalProfileDto> UpdateProfileAsync(
        int userId,
        TenantPortalProfileUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            // Resolve the account and tenant once; the previous implementation
            // looked the user up twice for a single update.
            var (user, tenant) = await ResolveUserAndTenantAsync(userId, ct);

            tenant.Phone = string.IsNullOrWhiteSpace(dto.Phone) ? null : dto.Phone.Trim();
            tenant.UpdatedAt = _timeProvider.GetUtcNow().UtcDateTime;

            await _audit.AddAsync(
                actor,
                "Updated",
                nameof(Tenant),
                tenant.Id,
                "Tenant updated contact details.",
                ct);
            await _uow.SaveChangesAsync(ct);

            return MapProfile(user, tenant);
        }, cancellationToken);

    public async Task<IReadOnlyList<TenantPortalLeaseDto>> GetLeasesAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var (_, tenant) = await ResolveUserAndTenantAsync(userId, cancellationToken);
        return await _queries.GetLeasesAsync(
            tenant.Id,
            _timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);
    }

    public async Task<PagedResult<TenantPortalPaymentDto>> GetPaymentsAsync(
        int userId,
        PagedQuery paging,
        CancellationToken cancellationToken = default)
    {
        var (_, tenant) = await ResolveUserAndTenantAsync(userId, cancellationToken);
        return await _queries.GetPaymentsAsync(tenant.Id, paging, cancellationToken);
    }

    public async Task<IReadOnlyList<TenantPortalRentSummaryDto>> GetRentSummaryAsync(
        int userId,
        CancellationToken cancellationToken = default)
    {
        var (_, tenant) = await ResolveUserAndTenantAsync(userId, cancellationToken);
        return await _queries.GetRentSummaryAsync(
            tenant.Id,
            _timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);
    }

    public async Task<PagedResult<TenantPortalMaintenanceDto>> GetMaintenanceAsync(
        int userId,
        PagedQuery paging,
        CancellationToken cancellationToken = default)
    {
        var (_, tenant) = await ResolveUserAndTenantAsync(userId, cancellationToken);
        return await _queries.GetMaintenanceAsync(tenant.Id, paging, cancellationToken);
    }

    public Task<TenantPortalMaintenanceDto> CreateMaintenanceAsync(
        int userId,
        TenantMaintenanceCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var (_, tenant) = await ResolveUserAndTenantAsync(userId, ct);
            var now = _timeProvider.GetUtcNow().UtcDateTime;

            if (!await _leases.HasActiveLeaseForTenantUnitAsync(tenant.Id, dto.UnitId, now, ct))
            {
                throw new ArgumentException(
                    "You can only submit requests for a unit on one of your active leases.");
            }

            var unit = await _units.GetWithPropertyAsync(dto.UnitId, ct)
                ?? throw new ArgumentException("Unit does not exist.");

            var entity = new MaintenanceRequest
            {
                PropertyId = unit.PropertyId,
                UnitId = unit.Id,
                TenantId = tenant.Id,
                Title = dto.Title.Trim(),
                Description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim(),
                Priority = MaintenancePriority.Medium,
                Status = MaintenanceStatus.Open
            };

            _maintenance.Add(entity);
            await _uow.SaveChangesAsync(ct);

            await _audit.AddAsync(
                actor,
                "Created",
                nameof(MaintenanceRequest),
                entity.Id,
                entity.Title,
                ct);
            await _uow.SaveChangesAsync(ct);

            return new TenantPortalMaintenanceDto
            {
                Id = entity.Id,
                PropertyId = entity.PropertyId,
                PropertyName = unit.Property?.Name ?? string.Empty,
                UnitId = entity.UnitId,
                UnitNumber = unit.UnitNumber,
                Title = entity.Title,
                Description = entity.Description,
                Priority = entity.Priority,
                Status = entity.Status,
                CreatedAtUtc = entity.CreatedAtUtc,
                UpdatedAtUtc = entity.UpdatedAtUtc
            };
        }, cancellationToken);

    private static TenantPortalProfileDto MapProfile(User user, Tenant tenant) => new()
    {
        TenantId = tenant.Id,
        FirstName = tenant.FirstName,
        LastName = tenant.LastName,
        Email = tenant.Email,
        Phone = tenant.Phone,
        AccountEmail = user.Email,
        Username = user.Username
    };

    private async Task<(User User, Tenant Tenant)> ResolveUserAndTenantAsync(
        int userId,
        CancellationToken cancellationToken)
    {
        var user = await _users.GetByIdAsync(userId, cancellationToken)
            ?? throw new UnauthorizedAccessException();
        if (user.Role != RoleType.Tenant)
            throw new UnauthorizedAccessException();

        var tenant = await _tenants.FindByUserIdAsync(userId, cancellationToken)
            ?? throw new UnauthorizedAccessException();

        return (user, tenant);
    }
}
