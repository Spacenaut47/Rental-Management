using System.Globalization;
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

    public async Task<DashboardAnalyticsDto> GetAnalyticsAsync(int days, CancellationToken cancellationToken = default)
    {
        if (days is not (7 or 30 or 90 or 180))
            throw new ArgumentException("days must be one of 7, 30, 90, or 180.", nameof(days));

        var now = DateTime.UtcNow;
        var today = now.Date;
        var from = today.AddDays(-(days - 1));
        var to = today.AddDays(1);
        var previousFrom = from.AddDays(-days);

        var payments = await _uow.GetRepository<Payment>().Query().AsNoTracking()
            .Where(p => p.PaidOnUtc >= from && p.PaidOnUtc < to)
            .ToListAsync(cancellationToken);

        var collected = payments.Sum(p => p.Amount);
        var previousCollected = await _uow.GetRepository<Payment>().Query().AsNoTracking()
            .Where(p => p.PaidOnUtc >= previousFrom && p.PaidOnUtc < from)
            .SumAsync(p => (decimal?)p.Amount, cancellationToken) ?? 0m;

        var changePercent = previousCollected == 0m
            ? 0d
            : (double)Math.Round((collected - previousCollected) / previousCollected * 100m, 1, MidpointRounding.AwayFromZero);

        var activeLeases = _uow.GetRepository<Lease>().Query().AsNoTracking()
            .Where(l => l.IsActive && l.StartDateUtc <= now && now < l.EndDateUtc);

        var totalUnits = await _uow.Units.Query().AsNoTracking().CountAsync(cancellationToken);
        var occupiedUnits = totalUnits == 0
            ? 0
            : await activeLeases.Select(l => l.UnitId).Distinct().CountAsync(cancellationToken);
        var occupancyRate = totalUnits == 0
            ? 0d
            : (double)Math.Round((decimal)occupiedUnits / totalUnits * 100m, 1, MidpointRounding.AwayFromZero);

        var leasesExpiringSoon = await activeLeases
            .CountAsync(l => l.EndDateUtc <= now.AddDays(30), cancellationToken);

        var dailyTotals = payments
            .GroupBy(p => p.PaidOnUtc.Date)
            .ToDictionary(g => g.Key, g => g.Sum(p => p.Amount));

        var revenueTrend = Enumerable.Range(0, days)
            .Select(offset =>
            {
                var date = from.AddDays(offset);
                return new RevenuePointDto
                {
                    Date = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                    Amount = dailyTotals.TryGetValue(date, out var amount) ? amount : 0m
                };
            })
            .ToList();

        var statuses = await _uow.GetRepository<MaintenanceRequest>().Query().AsNoTracking()
            .Select(m => m.Status)
            .ToListAsync(cancellationToken);

        var maintenanceByStatus = statuses
            .GroupBy(status => status.ToString())
            .OrderBy(group => group.Key, StringComparer.Ordinal)
            .Select(group => new StatusCountDto { Status = group.Key, Count = group.Count() })
            .ToList();

        return new DashboardAnalyticsDto
        {
            Days = days,
            Collected = collected,
            PreviousCollected = previousCollected,
            ChangePercent = changePercent,
            OccupancyRate = occupancyRate,
            LeasesExpiringSoon = leasesExpiringSoon,
            RevenueTrend = revenueTrend,
            MaintenanceByStatus = maintenanceByStatus
        };
    }
}
