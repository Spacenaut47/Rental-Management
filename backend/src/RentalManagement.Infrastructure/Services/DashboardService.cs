using System.Globalization;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Dashboard;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;

namespace RentalManagement.Infrastructure.Services;

public sealed class DashboardService : IDashboardService
{
    private readonly AppDbContext _db;
    private readonly TimeProvider _timeProvider;

    public DashboardService(AppDbContext db, TimeProvider timeProvider)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public async Task<DashboardSummaryDto> GetSummaryAsync(
        CancellationToken cancellationToken = default)
    {
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var activeLeases = _db.Leases
            .AsNoTracking()
            .Where(l => l.IsActive && l.StartDateUtc <= now && now < l.EndDateUtc);

        var expiringLeases = await _db.Leases
            .AsNoTracking()
            .Where(l => l.IsActive && l.EndDateUtc > now)
            .OrderBy(l => l.EndDateUtc)
            .Take(10)
            .Select(l => new DashboardLeaseActionDto
            {
                Id = l.Id,
                UnitId = l.UnitId,
                TenantId = l.LeaseTenants
                    .OrderBy(lt => lt.Role)
                    .ThenBy(lt => lt.TenantId)
                    .Select(lt => lt.TenantId)
                    .FirstOrDefault(),
                StartDateUtc = l.StartDateUtc,
                EndDateUtc = l.EndDateUtc,
                MonthlyRent = l.MonthlyRent,
                IsActive = l.IsActive && l.StartDateUtc <= now && now < l.EndDateUtc,
                StoredIsActive = l.IsActive
            })
            .ToListAsync(cancellationToken);

        var upcomingStarts = await _db.Leases
            .AsNoTracking()
            .Where(l => l.IsActive && l.StartDateUtc > now)
            .OrderBy(l => l.StartDateUtc)
            .Take(10)
            .Select(l => new DashboardLeaseActionDto
            {
                Id = l.Id,
                UnitId = l.UnitId,
                TenantId = l.LeaseTenants
                    .OrderBy(lt => lt.Role)
                    .ThenBy(lt => lt.TenantId)
                    .Select(lt => lt.TenantId)
                    .FirstOrDefault(),
                StartDateUtc = l.StartDateUtc,
                EndDateUtc = l.EndDateUtc,
                MonthlyRent = l.MonthlyRent,
                IsActive = l.IsActive && l.StartDateUtc <= now && now < l.EndDateUtc,
                StoredIsActive = l.IsActive
            })
            .ToListAsync(cancellationToken);

        var actionLeases = expiringLeases
            .Concat(upcomingStarts)
            .GroupBy(l => l.Id)
            .Select(g => g.First())
            .ToList();

        var actionMaintenance = await _db.MaintenanceRequests
            .AsNoTracking()
            .Where(m => m.Status != MaintenanceStatus.Resolved && m.Status != MaintenanceStatus.Closed)
            .OrderByDescending(m => m.Priority)
            .ThenByDescending(m => m.CreatedAtUtc)
            .Take(10)
            .Select(m => new DashboardMaintenanceActionDto
            {
                Id = m.Id,
                Title = m.Title,
                Priority = (int)m.Priority,
                Status = (int)m.Status,
                CreatedAtUtc = m.CreatedAtUtc
            })
            .ToListAsync(cancellationToken);

        var closedStatus = (int)MaintenanceStatus.Closed;
        var counts = await _db.Database
            .SqlQuery<SummaryCountsRow>($"""
                SELECT
                    (SELECT COUNT(*) FROM Properties) AS Properties,
                    (SELECT COUNT(*) FROM Tenants) AS Tenants,
                    (SELECT COUNT(*) FROM Units) AS Units,
                    (SELECT COUNT(DISTINCT UnitId) FROM Leases WHERE IsActive = 1 AND StartDateUtc <= {now} AND {now} < EndDateUtc) AS OccupiedUnits,
                    (SELECT COUNT(*) FROM Leases WHERE IsActive = 1 AND StartDateUtc <= {now} AND {now} < EndDateUtc) AS ActiveLeases,
                    (SELECT COUNT(*) FROM MaintenanceRequests WHERE Status <> {closedStatus}) AS OpenMaintenance
                """)
            .SingleAsync(cancellationToken);

        return new DashboardSummaryDto
        {
            Properties = counts.Properties,
            Tenants = counts.Tenants,
            Units = counts.Units,
            OccupiedUnits = counts.OccupiedUnits,
            ActiveLeases = counts.ActiveLeases,
            OpenMaintenance = counts.OpenMaintenance,
            TotalPayments = await _db.Payments
                .AsNoTracking()
                .SumAsync(p => (decimal?)p.Amount, cancellationToken) ?? 0m,
            MonthlyRent = await activeLeases
                .SumAsync(l => (decimal?)l.MonthlyRent, cancellationToken) ?? 0m,
            ActionLeases = actionLeases,
            ActionMaintenance = actionMaintenance
        };
    }

    public async Task<DashboardAnalyticsDto> GetAnalyticsAsync(
        int days,
        CancellationToken cancellationToken = default)
    {
        if (days is not (7 or 30 or 90 or 180 or 365))
            throw new ArgumentException("days must be one of 7, 30, 90, 180, or 365.", nameof(days));

        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var today = now.Date;
        var from = today.AddDays(-(days - 1));
        var to = today.AddDays(1);
        var previousFrom = from.AddDays(-days);

        // Aggregate daily totals in SQL (one row per day) instead of
        // materializing every payment in the window.
        var dailyRows = await _db.Payments
            .AsNoTracking()
            .Where(p => p.PaidOnUtc >= from && p.PaidOnUtc < to)
            .GroupBy(p => p.PaidOnUtc.Date)
            .Select(g => new { Date = g.Key, Total = g.Sum(p => p.Amount) })
            .ToListAsync(cancellationToken);

        var collected = dailyRows.Sum(r => r.Total);
        var previousCollected = await _db.Payments
            .AsNoTracking()
            .Where(p => p.PaidOnUtc >= previousFrom && p.PaidOnUtc < from)
            .SumAsync(p => (decimal?)p.Amount, cancellationToken) ?? 0m;

        var changePercent = previousCollected == 0m
            ? 0d
            : (double)Math.Round(
                (collected - previousCollected) / previousCollected * 100m,
                1,
                MidpointRounding.AwayFromZero);

        var expiringCutoff = now.AddDays(30);
        var counts = await _db.Database
            .SqlQuery<AnalyticsCountsRow>($"""
                SELECT
                    (SELECT COUNT(*) FROM Units) AS TotalUnits,
                    (SELECT COUNT(DISTINCT UnitId) FROM Leases WHERE IsActive = 1 AND StartDateUtc <= {now} AND {now} < EndDateUtc) AS OccupiedUnits,
                    (SELECT COUNT(*) FROM Leases WHERE IsActive = 1 AND StartDateUtc <= {now} AND {now} < EndDateUtc AND EndDateUtc <= {expiringCutoff}) AS LeasesExpiringSoon
                """)
            .SingleAsync(cancellationToken);

        var occupancyRate = counts.TotalUnits == 0
            ? 0d
            : (double)Math.Round(
                (decimal)counts.OccupiedUnits / counts.TotalUnits * 100m,
                1,
                MidpointRounding.AwayFromZero);

        var leasesExpiringSoon = counts.LeasesExpiringSoon;

        var dailyTotals = dailyRows.ToDictionary(r => r.Date, r => r.Total);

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

        // Count per status in SQL; only the (few) groups materialize. Sorting
        // by status name happens over that tiny result to preserve ordering.
        var statusCounts = await _db.MaintenanceRequests
            .AsNoTracking()
            .GroupBy(m => m.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var maintenanceByStatus = statusCounts
            .Select(g => new StatusCountDto { Status = g.Status.ToString(), Count = g.Count })
            .OrderBy(dto => dto.Status, StringComparer.Ordinal)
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

    private sealed record SummaryCountsRow(
        int Properties,
        int Tenants,
        int Units,
        int OccupiedUnits,
        int ActiveLeases,
        int OpenMaintenance);

    private sealed record AnalyticsCountsRow(
        int TotalUnits,
        int OccupiedUnits,
        int LeasesExpiringSoon);
}
