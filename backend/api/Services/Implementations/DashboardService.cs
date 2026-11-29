using backend.Domain.Entities;
using backend.Domain.Enums;
using backend.Dtos.Dashboard;
using backend.Repositories.Interfaces;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class DashboardService : IDashboardService
{
    private readonly IUnitOfWork _uow;

    public DashboardService(IUnitOfWork uow)
        => _uow = uow ?? throw new ArgumentNullException(nameof(uow));

    public async Task<DashboardSummaryDto> GetSummaryAsync(CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var activeLeases = _uow.GetRepository<Lease>().Query().AsNoTracking()
            .Where(l => l.IsActive && l.StartDateUtc <= now && now < l.EndDateUtc);

        return new DashboardSummaryDto
        {
            Properties = await _uow.Properties.Query().AsNoTracking().CountAsync(cancellationToken),
            Tenants = await _uow.GetRepository<Tenant>().Query().AsNoTracking().CountAsync(cancellationToken),
            Units = await _uow.Units.Query().AsNoTracking().CountAsync(cancellationToken),
            OccupiedUnits = await activeLeases.Select(l => l.UnitId).Distinct().CountAsync(cancellationToken),
            ActiveLeases = await activeLeases.CountAsync(cancellationToken),
            OpenMaintenance = await _uow.GetRepository<MaintenanceRequest>().Query().AsNoTracking()
                .CountAsync(m => m.Status != MaintenanceStatus.Closed, cancellationToken),
            TotalPayments = await _uow.GetRepository<Payment>().Query().AsNoTracking()
                .SumAsync(p => (decimal?)p.Amount, cancellationToken) ?? 0m,
            MonthlyRent = await activeLeases.SumAsync(l => (decimal?)l.MonthlyRent, cancellationToken) ?? 0m
        };
    }
}
