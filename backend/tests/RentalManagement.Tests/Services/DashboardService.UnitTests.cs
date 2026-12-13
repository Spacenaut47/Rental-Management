using System.Globalization;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Application.Dtos.Dashboard;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace RentalManagement.Tests.Services;

public class DashboardServiceUnitTests
{
    private readonly Mock<IUnitOfWork> _uow = new();

    [Fact]
    public async Task GetSummaryAsync_AggregatesCurrentWorkspace()
    {
        var db = CreateContext(nameof(GetSummaryAsync_AggregatesCurrentWorkspace));
        var now = DateTime.UtcNow;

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
            new Tenant { Id = 1, FirstName = "A", LastName = "One", Email = "a@test.com" },
            new Tenant { Id = 2, FirstName = "B", LastName = "Two", Email = "b@test.com" });
        db.Leases.AddRange(
            new Lease
            {
                Id = 1,
                UnitId = 1,
                TenantId = 1,
                MonthlyRent = 1000m,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(30)
            },
            new Lease
            {
                Id = 2,
                UnitId = 2,
                TenantId = 2,
                MonthlyRent = 1200m,
                StartDateUtc = now.AddDays(-40),
                EndDateUtc = now.AddDays(-10)
            },
            new Lease
            {
                Id = 3,
                UnitId = 3,
                TenantId = 1,
                MonthlyRent = 1400m,
                IsActive = false,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(30)
            });
        db.Payments.AddRange(
            new Payment { Id = 1, LeaseId = 1, Amount = 250.50m },
            new Payment { Id = 2, LeaseId = 1, Amount = 100.25m });
        db.MaintenanceRequests.AddRange(
            new MaintenanceRequest { Id = 1, PropertyId = 1, Title = "Leak", Status = MaintenanceStatus.Open },
            new MaintenanceRequest { Id = 2, PropertyId = 1, Title = "Done", Status = MaintenanceStatus.Closed });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        _uow.Setup(u => u.Properties).Returns(new GenericRepository<Property>(db));
        _uow.Setup(u => u.Units).Returns(new GenericRepository<Unit>(db));
        _uow.Setup(u => u.GetRepository<Tenant>()).Returns(new GenericRepository<Tenant>(db));
        _uow.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
        _uow.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
        _uow.Setup(u => u.GetRepository<MaintenanceRequest>())
            .Returns(new GenericRepository<MaintenanceRequest>(db));

        var service = new DashboardService(_uow.Object);

        var result = await service.GetSummaryAsync(TestContext.Current.CancellationToken);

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
        var db = CreateContext(nameof(GetSummaryAsync_ReturnsZeroTotals_ForEmptyDatabase));
        _uow.Setup(u => u.Properties).Returns(new GenericRepository<Property>(db));
        _uow.Setup(u => u.Units).Returns(new GenericRepository<Unit>(db));
        _uow.Setup(u => u.GetRepository<Tenant>()).Returns(new GenericRepository<Tenant>(db));
        _uow.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
        _uow.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
        _uow.Setup(u => u.GetRepository<MaintenanceRequest>())
            .Returns(new GenericRepository<MaintenanceRequest>(db));

        var result = await new DashboardService(_uow.Object)
            .GetSummaryAsync(TestContext.Current.CancellationToken);

        result.Properties.Should().Be(0);
        result.TotalPayments.Should().Be(0m);
        result.MonthlyRent.Should().Be(0m);
    }

    [Fact]
    public async Task GetAnalyticsAsync_ComputesTrendOccupancyExpiryAndMaintenance()
    {
        var db = CreateContext(nameof(GetAnalyticsAsync_ComputesTrendOccupancyExpiryAndMaintenance));
        var now = DateTime.UtcNow;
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
            new Tenant { Id = 1, FirstName = "A", LastName = "One", Email = "a@test.com" },
            new Tenant { Id = 2, FirstName = "B", LastName = "Two", Email = "b@test.com" });
        db.Leases.AddRange(
            new Lease
            {
                Id = 1,
                UnitId = 1,
                TenantId = 1,
                MonthlyRent = 1000m,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(10)
            },
            new Lease
            {
                Id = 2,
                UnitId = 2,
                TenantId = 2,
                MonthlyRent = 1200m,
                StartDateUtc = now.AddDays(-40),
                EndDateUtc = now.AddDays(40)
            },
            new Lease
            {
                Id = 3,
                UnitId = 3,
                TenantId = 1,
                MonthlyRent = 1400m,
                IsActive = false,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(5)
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

        _uow.Setup(u => u.Units).Returns(new GenericRepository<Unit>(db));
        _uow.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
        _uow.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
        _uow.Setup(u => u.GetRepository<MaintenanceRequest>())
            .Returns(new GenericRepository<MaintenanceRequest>(db));

        var result = await new DashboardService(_uow.Object)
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
        var db = CreateContext(nameof(GetAnalyticsAsync_ReturnsZeroedTrend_ForEmptyDatabase));
        _uow.Setup(u => u.Units).Returns(new GenericRepository<Unit>(db));
        _uow.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
        _uow.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
        _uow.Setup(u => u.GetRepository<MaintenanceRequest>())
            .Returns(new GenericRepository<MaintenanceRequest>(db));

        var result = await new DashboardService(_uow.Object)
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
    public async Task GetAnalyticsAsync_RejectsUnsupportedDayRanges()
    {
        Func<Task> act = () => new DashboardService(_uow.Object).GetAnalyticsAsync(14);

        await act.Should().ThrowAsync<ArgumentException>();
    }

    private static AppDbContext CreateContext(string name)
        => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(name).Options);
}
