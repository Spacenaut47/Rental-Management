using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services;

public class MaintenanceServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    private const string Actor = "unittest";

    [Fact]
    public async Task CreateAsync_AddsRequest_SavesAndLogs()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var created = await service.CreateAsync(
            new MaintenanceCreateDto
            {
                PropertyId = 1,
                Title = "Broken AC",
                Description = "AC not cooling"
            },
            Actor,
            TestContext.Current.CancellationToken);

        created.Should().NotBeNull();
        created.Id.Should().BePositive();
        created.Title.Should().Be("Broken AC");
        created.Status.Should().Be(MaintenanceStatus.Open);

        var persisted = await database.Db.MaintenanceRequests
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Title.Should().Be("Broken AC");

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Actor.Should().Be(Actor);
        audit.Action.Should().Be("Created");
        audit.EntityName.Should().Be(nameof(MaintenanceRequest));
        audit.EntityId.Should().Be(created.Id);
        audit.Details.Should().Be("Broken AC");
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenPropertyMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var act = () => CreateService(database.Db).CreateAsync(
            new MaintenanceCreateDto { PropertyId = 404, Title = "Leak" }, Actor);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("Property does not exist.");
    }

    [Fact]
    public async Task GetAsync_ReturnsFilteredResults()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        database.Db.MaintenanceRequests.AddRange(
            new MaintenanceRequest { Id = 1, PropertyId = 1, Title = "Leak" },
            new MaintenanceRequest { Id = 2, PropertyId = 2, Title = "AC Issue" });
        // No Property rows: queries filter on MaintenanceRequests.PropertyId
        // only, which does not require the FK targets to exist in the
        // in-memory-style seed below — but SQLite enforces FKs, so add them.
        database.Db.Properties.AddRange(
            new Property
            {
                Id = 1,
                Name = "P1",
                AddressLine1 = "1",
                City = "C",
                State = "S",
                Zip = "Z",
                Country = "X"
            },
            new Property
            {
                Id = 2,
                Name = "P2",
                AddressLine1 = "2",
                City = "C",
                State = "S",
                Zip = "Z",
                Country = "X"
            });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var results = await service.GetAsync(
            new PagedQuery(),
            propertyId: 1,
            cancellationToken: TestContext.Current.CancellationToken);

        results.Items.Should().ContainSingle(r => r.Title == "Leak");
    }

    [Fact]
    public async Task GetById_ReturnsNull_WhenMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var result = await CreateService(database.Db).GetByIdAsync(
            999, TestContext.Current.CancellationToken);

        result.Should().BeNull();
    }

    [Fact]
    public async Task UpdateAsync_Updates_WhenExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 10, PropertyId = 1, Title = "Old" });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var updated = await service.UpdateAsync(
            10,
            new MaintenanceUpdateDto
            {
                Title = "Updated",
                Description = "Fixed",
                Priority = MaintenancePriority.Low,
                Status = MaintenanceStatus.InProgress
            },
            Actor,
            TestContext.Current.CancellationToken);

        updated.Should().NotBeNull();
        updated!.Title.Should().Be("Updated");
        updated.UpdatedAtUtc.Should().Be(Now.UtcDateTime);

        var persisted = await database.Db.MaintenanceRequests
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Title.Should().Be("Updated");
        persisted.Status.Should().Be(MaintenanceStatus.InProgress);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Updated");
        audit.EntityId.Should().Be(10);
    }

    [Fact]
    public async Task UpdateAsync_Updates_WhenConcurrencyTokenMatches()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        var previousUpdate = Now.UtcDateTime.AddMinutes(-5);
        database.Db.MaintenanceRequests.Add(new MaintenanceRequest
        {
            Id = 12,
            PropertyId = 1,
            Title = "Old",
            UpdatedAtUtc = previousUpdate
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var updated = await service.UpdateAsync(
            12,
            new MaintenanceUpdateDto
            {
                Title = "Updated",
                Status = MaintenanceStatus.Resolved,
                UpdatedAtUtc = previousUpdate
            },
            Actor,
            TestContext.Current.CancellationToken);

        updated.Should().NotBeNull();
        updated!.Title.Should().Be("Updated");
        updated.Status.Should().Be(MaintenanceStatus.Resolved);
        updated.UpdatedAtUtc.Should().Be(Now.UtcDateTime);
    }

    [Fact]
    public async Task UpdateAsync_Throws_WhenConcurrencyTokenIsStale()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(new MaintenanceRequest
        {
            Id = 13,
            PropertyId = 1,
            Title = "Current title",
            UpdatedAtUtc = Now.UtcDateTime
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.UpdateAsync(
            13,
            new MaintenanceUpdateDto
            {
                Title = "Stale edit",
                Status = MaintenanceStatus.InProgress,
                UpdatedAtUtc = Now.UtcDateTime.AddMinutes(-5)
            },
            Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Maintenance request was modified by another user.*");

        var persisted = await database.Db.MaintenanceRequests
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Title.Should().Be("Current title");
        persisted.Status.Should().Be(MaintenanceStatus.Open);
    }

    [Fact]
    public async Task UpdateAsync_Throws_WhenReopeningClosedRequest()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(new MaintenanceRequest
        {
            Id = 11,
            PropertyId = 1,
            Title = "Closed one",
            Status = MaintenanceStatus.Closed
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.UpdateAsync(
            11,
            new MaintenanceUpdateDto
            {
                Title = "Closed one",
                Status = MaintenanceStatus.Open
            },
            Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Closed maintenance requests cannot be reopened.");
    }

    [Fact]
    public async Task DeleteAsync_Removes_WhenExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 20, PropertyId = 1, Title = "DeleteMe" });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var deleted = await service.DeleteAsync(
            20, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeTrue();
        (await database.Db.MaintenanceRequests
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Deleted");
        audit.EntityId.Should().Be(20);
    }

    [Fact]
    public async Task DeleteAsync_ReturnsFalse_WhenNotFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var deleted = await CreateService(database.Db).DeleteAsync(
            999, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeFalse();
    }

    private static MaintenanceService CreateService(
        AppDbContext db,
        IAuditLogWriter? audit = null) =>
        new(
            new MaintenanceStore(db),
            new MaintenanceQueries(db),
            new PropertyStore(db),
            new UnitStore(db),
            new TenantStore(db),
            new LeaseStore(db),
            new UnitOfWork(db),
            audit ?? new AuditLogWriter(db),
            TestMapper.Create(),
            new FixedTimeProvider(Now));

    private static void SeedProperty(AppDbContext db) =>
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Test Property",
            AddressLine1 = "123",
            City = "C",
            State = "S",
            Zip = "Z",
            Country = "X"
        });
}
