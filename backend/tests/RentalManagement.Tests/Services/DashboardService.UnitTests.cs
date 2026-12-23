using System.Globalization;
using FluentAssertions;
using RentalManagement.Application.Dtos.Dashboard;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Services;
using Xunit;

namespace RentalManagement.Tests.Services;

public class DashboardServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task GetSummaryAsync_AggregatesCurrentWorkspace()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var now = Now.UtcDateTime;

        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Main",
            AddressLine1 = "1 Main St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US"
        });
        db.Units.AddRange(
            new Unit { Id = 1, PropertyId = 1, UnitNumber = "101", Rent = 1000m },
            new Unit { Id = 2, PropertyId = 1, UnitNumber = "102", Rent = 1200m },
            new Unit { Id = 3, PropertyId = 1, UnitNumber = "103", Rent = 1400m });
        db.Tenants.AddRange(
            new Tenant { Id = 1, FirstName = "A", LastName = "One", Email = "a@test.com", NormalizedEmail = "A@TEST.COM" },
            new Tenant { Id = 2, FirstName = "B", LastName = "Two", Email = "b@test.com", NormalizedEmail = "B@TEST.COM" });
        db.Leases.AddRange(
            new Lease
            {
                Id = 1,
                UnitId = 1,

                MonthlyRent = 1000m,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(30)
            ,
                LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
            },
            new Lease
            {
                Id = 2,
                UnitId = 2,

                MonthlyRent = 1200m,
                StartDateUtc = now.AddDays(-40),
                EndDateUtc = now.AddDays(-10)
            ,
                LeaseTenants = [new LeaseTenant { TenantId = 2, Role = LeaseTenantRole.Primary }]
            },
            new Lease
            {
                Id = 3,
                UnitId = 3,

                MonthlyRent = 1400m,
                IsActive = false,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(30)
            ,
                LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
            });
        db.Payments.AddRange(
            new Payment { Id = 1, LeaseId = 1, Amount = 250.50m },
            new Payment { Id = 2, LeaseId = 1, Amount = 100.25m });
        db.MaintenanceRequests.AddRange(
            new MaintenanceRequest { Id = 1, PropertyId = 1, Title = "Leak", Status = MaintenanceStatus.Open },
            new MaintenanceRequest { Id = 2, PropertyId = 1, Title = "Done", Status = MaintenanceStatus.Closed });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var result = await new DashboardService(db, new FixedTimeProvider(Now))
            .GetSummaryAsync(TestContext.Current.CancellationToken);

        result.Properties.Should().Be(1);
        result.Tenants.Should().Be(2);
        result.Units.Should().Be(3);
        result.OccupiedUnits.Should().Be(1);
        result.ActiveLeases.Should().Be(1);
        result.OpenMaintenance.Should().Be(1);
        result.TotalPayments.Should().Be(350.75m);
        result.MonthlyRent.Should().Be(1000m);
    }

    [Fact]
    public async Task GetSummaryAsync_ReturnsZeroTotals_ForEmptyDatabase()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var result = await new DashboardService(database.Db, new FixedTimeProvider(Now))
            .GetSummaryAsync(TestContext.Current.CancellationToken);

        result.Properties.Should().Be(0);
        result.TotalPayments.Should().Be(0m);
        result.MonthlyRent.Should().Be(0m);
    }

    [Fact]
    public async Task GetAnalyticsAsync_ComputesTrendOccupancyExpiryAndMaintenance()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var now = Now.UtcDateTime;
        var today = now.Date;

        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Main",
            AddressLine1 = "1 Main St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US"
        });
        db.Units.AddRange(
            new Unit { Id = 1, PropertyId = 1, UnitNumber = "101", Rent = 1000m },
            new Unit { Id = 2, PropertyId = 1, UnitNumber = "102", Rent = 1200m },
            new Unit { Id = 3, PropertyId = 1, UnitNumber = "103", Rent = 1400m });
        db.Tenants.AddRange(
            new Tenant { Id = 1, FirstName = "A", LastName = "One", Email = "a@test.com", NormalizedEmail = "A@TEST.COM" },
            new Tenant { Id = 2, FirstName = "B", LastName = "Two", Email = "b@test.com", NormalizedEmail = "B@TEST.COM" });
        db.Leases.AddRange(
            new Lease
            {
                Id = 1,
                UnitId = 1,

                MonthlyRent = 1000m,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(10)
            ,
                LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
            },
            new Lease
            {
                Id = 2,
                UnitId = 2,

                MonthlyRent = 1200m,
                StartDateUtc = now.AddDays(-40),
                EndDateUtc = now.AddDays(40)
            ,
                LeaseTenants = [new LeaseTenant { TenantId = 2, Role = LeaseTenantRole.Primary }]
            },
            new Lease
            {
                Id = 3,
                UnitId = 3,

                MonthlyRent = 1400m,
                IsActive = false,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(5)
            ,
                LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
            });
        db.Payments.AddRange(
            new Payment { Id = 1, LeaseId = 1, Amount = 100.50m, PaidOnUtc = today.AddDays(-5).AddHours(10) },
            new Payment { Id = 2, LeaseId = 1, Amount = 25.25m, PaidOnUtc = today.AddHours(10) },
            new Payment { Id = 3, LeaseId = 1, Amount = 200m, PaidOnUtc = today.AddDays(-7).AddHours(10) },
            new Payment { Id = 4, LeaseId = 1, Amount = 999m, PaidOnUtc = today.AddDays(-14).AddHours(10) });
        db.MaintenanceRequests.AddRange(
            new MaintenanceRequest { Id = 1, PropertyId = 1, Title = "A", Status = MaintenanceStatus.Open },
            new MaintenanceRequest { Id = 2, PropertyId = 1, Title = "B", Status = MaintenanceStatus.Open },
            new MaintenanceRequest { Id = 3, PropertyId = 1, Title = "C", Status = MaintenanceStatus.InProgress },
            new MaintenanceRequest { Id = 4, PropertyId = 1, Title = "D", Status = MaintenanceStatus.Closed });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var result = await new DashboardService(db, new FixedTimeProvider(Now))
            .GetAnalyticsAsync(7, TestContext.Current.CancellationToken);

        result.Days.Should().Be(7);
        result.Collected.Should().Be(125.75m);
        result.PreviousCollected.Should().Be(200m);
        result.ChangePercent.Should().Be(-37.1);
        result.OccupancyRate.Should().Be(66.7);
        result.LeasesExpiringSoon.Should().Be(1);
        result.RevenueTrend.Should().HaveCount(7);
        result.RevenueTrend[0].Date.Should().Be(today.AddDays(-6).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        result.RevenueTrend[0].Amount.Should().Be(0m);
        result.RevenueTrend[1].Amount.Should().Be(100.50m);
        result.RevenueTrend[6].Date.Should().Be(today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        result.RevenueTrend[6].Amount.Should().Be(25.25m);
        result.MaintenanceByStatus.Should().BeEquivalentTo(
        [
            new StatusCountDto { Status = "Closed", Count = 1 },
            new StatusCountDto { Status = "InProgress", Count = 1 },
            new StatusCountDto { Status = "Open", Count = 2 }
        ], options => options.WithStrictOrdering());
    }

    [Fact]
    public async Task GetAnalyticsAsync_ReturnsZeroedTrend_ForEmptyDatabase()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var result = await new DashboardService(database.Db, new FixedTimeProvider(Now))
            .GetAnalyticsAsync(30, TestContext.Current.CancellationToken);

        result.Days.Should().Be(30);
        result.Collected.Should().Be(0m);
        result.PreviousCollected.Should().Be(0m);
        result.ChangePercent.Should().Be(0);
        result.OccupancyRate.Should().Be(0);
        result.LeasesExpiringSoon.Should().Be(0);
        result.RevenueTrend.Should().HaveCount(30);
        result.RevenueTrend.Should().OnlyContain(point => point.Amount == 0m);
        result.MaintenanceByStatus.Should().BeEmpty();
    }

    [Fact]
    public async Task GetAnalyticsAsync_AcceptsOneYearRange()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var result = await new DashboardService(database.Db, new FixedTimeProvider(Now))
            .GetAnalyticsAsync(365, TestContext.Current.CancellationToken);

        result.Days.Should().Be(365);
        result.RevenueTrend.Should().HaveCount(365);
    }

    [Fact]
    public async Task GetAnalyticsAsync_RejectsUnsupportedDayRanges()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = new DashboardService(database.Db, new FixedTimeProvider(Now));

        Func<Task> act = () => service.GetAnalyticsAsync(14);

        await act.Should().ThrowAsync<ArgumentException>();
    }

    [Fact]
    public async Task GetSummaryAsync_IncludesActionLeasesAndOpenMaintenance()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;

        var property = new Property { Name = "Oak", AddressLine1 = "1 Oak", City = "Austin", State = "TX", Zip = "78701", Country = "USA" };
        var tenant = new Tenant { FirstName = "Ada", LastName = "Lovelace", Email = "ada@test.local" };
        db.AddRange(property, tenant);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var unit1 = new Unit { PropertyId = property.Id, UnitNumber = "1A", Bedrooms = 1, Bathrooms = 1, Rent = 1000, SizeSqFt = 500 };
        var unit2 = new Unit { PropertyId = property.Id, UnitNumber = "2A", Bedrooms = 1, Bathrooms = 1, Rent = 1200, SizeSqFt = 600 };
        db.AddRange(unit1, unit2);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var nowUtc = Now.UtcDateTime;
        db.Leases.AddRange(
            new Lease { UnitId = unit1.Id, StartDateUtc = nowUtc.AddDays(-20), EndDateUtc = nowUtc.AddDays(10), MonthlyRent = 1000, SecurityDeposit = 500, IsActive = true, LeaseTenants = [new LeaseTenant { TenantId = tenant.Id, Role = LeaseTenantRole.Primary }] },
            new Lease { UnitId = unit2.Id, StartDateUtc = nowUtc.AddDays(5), EndDateUtc = nowUtc.AddDays(100), MonthlyRent = 1200, SecurityDeposit = 500, IsActive = true, LeaseTenants = [new LeaseTenant { TenantId = tenant.Id, Role = LeaseTenantRole.Primary }] });

        db.MaintenanceRequests.AddRange(
            new MaintenanceRequest { PropertyId = property.Id, Title = "Urgent", Description = "d", Priority = MaintenancePriority.Urgent, Status = MaintenanceStatus.Open, CreatedAtUtc = nowUtc.AddDays(-1) },
            new MaintenanceRequest { PropertyId = property.Id, Title = "Done", Description = "d", Priority = MaintenancePriority.High, Status = MaintenanceStatus.Resolved, CreatedAtUtc = nowUtc.AddDays(-1) });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var summary = await new DashboardService(db, new FixedTimeProvider(Now))
            .GetSummaryAsync(TestContext.Current.CancellationToken);

        summary.ActionLeases.Should().HaveCount(2);
        summary.ActionMaintenance.Should().ContainSingle(m => m.Title == "Urgent");
    }
}
