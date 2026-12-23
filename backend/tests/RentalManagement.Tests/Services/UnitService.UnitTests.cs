using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using RentalManagement.Application.Dtos.Units;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services.UnitTests;

public class UnitServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    private const string Actor = "unittest";

    [Fact]
    public async Task CreateAsync_AddsUnit_SavesAndLogs()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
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
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        var service = CreateService(db);
        var dto = new UnitCreateDto
        {
            PropertyId = 1,
            UnitNumber = "101",
            Bedrooms = 2,
            Bathrooms = 1,
            Rent = 1000,
            SizeSqFt = 750
        };

        var created = await service.CreateAsync(
            dto, Actor, TestContext.Current.CancellationToken);

        created.Should().NotBeNull();
        created.Id.Should().BePositive();
        created.UnitNumber.Should().Be("101");
        created.IsOccupied.Should().BeFalse("occupancy is derived from leases, not the request");

        var persisted = await db.Units
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.UnitNumber.Should().Be("101");

        var audit = await db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Actor.Should().Be(Actor);
        audit.Action.Should().Be("Created");
        audit.EntityName.Should().Be(nameof(Unit));
        audit.EntityId.Should().Be(created.Id);
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenPropertyDoesNotExist()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);
        var dto = new UnitCreateDto { PropertyId = 404, UnitNumber = "101" };

        var act = () => service.CreateAsync(dto, Actor);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("Property does not exist.");
        (await database.Db.Units
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task UpdateAsync_ReturnsNull_WhenNotFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);
        var dto = new UnitUpdateDto { PropertyId = 1, UnitNumber = "X" };

        var result = await service.UpdateAsync(
            999, dto, Actor, TestContext.Current.CancellationToken);

        result.Should().BeNull();
        (await database.Db.AuditLogs
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task UpdateAsync_Updates_WhenExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var now = Now.UtcDateTime;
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
        db.Units.Add(new Unit { Id = 10, PropertyId = 1, UnitNumber = "10A" });
        db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "A",
            LastName = "Tenant",
            Email = "a@test.com",
            NormalizedEmail = "A@TEST.COM"
        });
        db.Leases.Add(new Lease
        {
            Id = 1,
            UnitId = 10,
            IsActive = true,
            StartDateUtc = now.AddDays(-1),
            EndDateUtc = now.AddDays(1),
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();
        var service = CreateService(db);

        var updated = await service.UpdateAsync(
            10,
            new UnitUpdateDto { PropertyId = 1, UnitNumber = "10B" },
            Actor,
            TestContext.Current.CancellationToken);

        updated.Should().NotBeNull();
        updated!.UnitNumber.Should().Be("10B");
        updated.IsOccupied.Should().BeTrue();

        var persisted = await db.Units
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.UnitNumber.Should().Be("10B");

        var audit = await db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Updated");
        audit.EntityName.Should().Be(nameof(Unit));
        audit.EntityId.Should().Be(10);
    }

    [Fact]
    public async Task DeleteAsync_Removes_WhenExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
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
        db.Units.Add(new Unit { Id = 55, PropertyId = 1, UnitNumber = "DEL" });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();
        var service = CreateService(db);

        var deleted = await service.DeleteAsync(
            55, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeTrue();
        (await db.Units
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);

        var audit = await db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Deleted");
        audit.EntityName.Should().Be(nameof(Unit));
        audit.EntityId.Should().Be(55);
    }

    [Fact]
    public async Task DeleteAsync_ReturnsFalse_WhenNotFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);

        var deleted = await service.DeleteAsync(
            999, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeFalse();
        (await database.Db.AuditLogs
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task DeleteAsync_Throws_WhenUnitHasLeases()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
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
        db.Units.Add(new Unit { Id = 55, PropertyId = 1, UnitNumber = "DEL" });
        db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "A",
            LastName = "Tenant",
            Email = "a@test.com",
            NormalizedEmail = "A@TEST.COM"
        });
        db.Leases.Add(new Lease
        {
            Id = 1,
            UnitId = 55,
            StartDateUtc = Now.UtcDateTime.AddDays(-1),
            EndDateUtc = Now.UtcDateTime.AddDays(30),
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();
        var service = CreateService(db);

        var act = () => service.DeleteAsync(55, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Cannot delete a unit that is referenced by leases.");
        (await db.Units
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(1);
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenDuplicateUnitNumberInSameProperty()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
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
        db.Units.Add(new Unit { Id = 1, PropertyId = 1, UnitNumber = "101" });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();
        var service = CreateService(db);

        var act = () => service.CreateAsync(new UnitCreateDto { PropertyId = 1, UnitNumber = "101" }, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("A unit with this number already exists for this property.");
    }

    [Fact]
    public async Task UpdateAsync_Throws_WhenDuplicateUnitNumberInSameProperty()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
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
        db.Units.AddRange(
            new Unit { Id = 1, PropertyId = 1, UnitNumber = "101" },
            new Unit { Id = 2, PropertyId = 1, UnitNumber = "102" });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();
        var service = CreateService(db);

        var act = () => service.UpdateAsync(2, new UnitUpdateDto { PropertyId = 1, UnitNumber = "101" }, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("A unit with this number already exists for this property.");
    }

    private static UnitService CreateService(AppDbContext db, IAuditLogWriter? audit = null) =>
        new(
            new UnitStore(db),
            new UnitQueries(db, new FixedTimeProvider(Now)),
            new PropertyStore(db),
            new UnitOfWork(db),
            audit ?? new AuditLogWriter(db),
            TestMapper.Create(),
            new FixedTimeProvider(Now));
}
