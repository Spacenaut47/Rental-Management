using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services.UnitTests;

public class PropertyServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    private const string Actor = "unittest";

    [Fact]
    public async Task CreateAsync_Maps_AddsAndSaves_ReturnsReadDto()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);
        var dto = new PropertyCreateDto
        {
            Name = "UnitTestProp",
            AddressLine1 = "Addr",
            City = "C",
            State = "S",
            Zip = "Z",
            Country = "X"
        };

        var created = await service.CreateAsync(
            dto, Actor, TestContext.Current.CancellationToken);

        created.Should().NotBeNull();
        created.Id.Should().BePositive();
        created.Name.Should().Be(dto.Name);
        created.AddressLine1.Should().Be(dto.AddressLine1);

        var persisted = await database.Db.Properties
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Name.Should().Be(dto.Name);
    }

    [Fact]
    public async Task UpdateAsync_ReturnsNull_WhenNotFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);
        var dto = new PropertyUpdateDto
        {
            Name = "Nope",
            AddressLine1 = "A",
            City = "C",
            State = "S",
            Zip = "Z",
            Country = "X"
        };

        var result = await service.UpdateAsync(
            999, dto, Actor, TestContext.Current.CancellationToken);

        result.Should().BeNull();
        (await database.Db.Properties
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task UpdateAsync_Updates_WhenExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var existing = new Property
        {
            Id = 10,
            Name = "OldName",
            AddressLine1 = "OldAddr",
            City = "OldCity",
            State = "OS",
            Zip = "OZ",
            Country = "OX"
        };
        database.Db.Properties.Add(existing);
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var service = CreateService(database.Db);
        var dto = new PropertyUpdateDto
        {
            Name = "NewName",
            AddressLine1 = existing.AddressLine1,
            City = existing.City,
            State = existing.State,
            Zip = existing.Zip,
            Country = existing.Country
        };

        var updated = await service.UpdateAsync(
            existing.Id, dto, Actor, TestContext.Current.CancellationToken);

        updated.Should().NotBeNull();
        updated!.Name.Should().Be("NewName");
        updated.UpdatedAt.Should().Be(Now.UtcDateTime);

        var persisted = await database.Db.Properties
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Name.Should().Be("NewName");
        persisted.UpdatedAt.Should().Be(Now.UtcDateTime);
    }

    [Fact]
    public async Task DeleteAsync_RemovesAndSaves_WhenExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        database.Db.Properties.Add(new Property
        {
            Id = 55,
            Name = "ToDelete",
            AddressLine1 = "Addr",
            City = "C",
            State = "S",
            Zip = "Z",
            Country = "X"
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var service = CreateService(database.Db);

        var deleted = await service.DeleteAsync(
            55, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeTrue();
        (await database.Db.Properties
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task DeleteAsync_ReturnsFalse_WhenMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);

        var deleted = await service.DeleteAsync(
            999, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeFalse();
    }

    [Fact]
    public async Task DeleteAsync_Throws_WhenPropertyHasUnits()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var property = new Property
        {
            Id = 71,
            Name = "Occupied Property",
            AddressLine1 = "1 Main Street",
            City = "Springfield",
            State = "IL",
            Zip = "62701",
            Country = "USA"
        };
        database.Db.Properties.Add(property);
        database.Db.Units.Add(new Unit
        {
            Id = 1,
            PropertyId = property.Id,
            UnitNumber = "1A",
            Bedrooms = 1,
            Bathrooms = 1,
            Rent = 1000,
            SizeSqFt = 500
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var service = CreateService(database.Db);

        var act = () => service.DeleteAsync(property.Id, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Cannot delete a property that still has units.");
        (await database.Db.Properties
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(1);
    }

    [Fact]
    public async Task DeleteAsync_Throws_WhenPropertyHasMaintenanceRequests()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var property = new Property
        {
            Id = 72,
            Name = "Property With Maintenance",
            AddressLine1 = "2 Main Street",
            City = "Springfield",
            State = "IL",
            Zip = "62701",
            Country = "USA"
        };
        database.Db.Properties.Add(property);
        database.Db.MaintenanceRequests.Add(new MaintenanceRequest
        {
            Id = 1,
            PropertyId = property.Id,
            Title = "Repair request"
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var service = CreateService(database.Db);

        var act = () => service.DeleteAsync(property.Id, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Cannot delete a property with maintenance requests.");
        (await database.Db.Properties
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(1);
    }

    [Fact]
    public async Task CreateAsync_RollsBackProperty_WhenAuditWriteFails()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var service = CreateService(database.Db, FailingAuditWriter());
        var dto = new PropertyCreateDto
        {
            Name = "Rollback Towers",
            AddressLine1 = "1 Main St",
            City = "Springfield",
            State = "IL",
            Zip = "62701",
            Country = "USA"
        };

        var act = () => service.CreateAsync(dto, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("audit unavailable");
        (await database.Db.Properties
            .AsNoTracking()
            .CountAsync(cancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task CreateAsync_WritesAuditEntry_OnSuccess()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var service = CreateService(database.Db);
        var dto = new PropertyCreateDto
        {
            Name = "Audited Heights",
            AddressLine1 = "2 Main St",
            City = "Springfield",
            State = "IL",
            Zip = "62701",
            Country = "USA"
        };

        var created = await service.CreateAsync(dto, Actor, cancellationToken);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(cancellationToken);
        audit.Actor.Should().Be(Actor);
        audit.Action.Should().Be("Created");
        audit.EntityName.Should().Be(nameof(Property));
        audit.EntityId.Should().Be(created.Id);
        audit.Details.Should().Contain(dto.Name);
    }

    [Fact]
    public async Task UpdateAsync_RollsBack_WhenAuditFails()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        database.Db.Properties.Add(new Property
        {
            Id = 5,
            Name = "Original Name",
            AddressLine1 = "1 Main St",
            City = "Springfield",
            State = "IL",
            Zip = "62701",
            Country = "USA"
        });
        await database.Db.SaveChangesAsync(cancellationToken);
        database.Db.ChangeTracker.Clear();

        var service = CreateService(database.Db, FailingAuditWriter());
        var dto = new PropertyUpdateDto
        {
            Name = "Changed Name",
            AddressLine1 = "1 Main St",
            City = "Springfield",
            State = "IL",
            Zip = "62701",
            Country = "USA"
        };

        var act = () => service.UpdateAsync(5, dto, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("audit unavailable");
        var persisted = await database.Db.Properties
            .AsNoTracking()
            .SingleAsync(cancellationToken);
        persisted.Name.Should().Be("Original Name");
    }

    [Fact]
    public async Task DeleteAsync_RollsBack_WhenAuditFails()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        database.Db.Properties.Add(new Property
        {
            Id = 6,
            Name = "Keep Me",
            AddressLine1 = "1 Main St",
            City = "Springfield",
            State = "IL",
            Zip = "62701",
            Country = "USA"
        });
        await database.Db.SaveChangesAsync(cancellationToken);
        database.Db.ChangeTracker.Clear();

        var service = CreateService(database.Db, FailingAuditWriter());

        var act = () => service.DeleteAsync(6, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("audit unavailable");
        (await database.Db.Properties
            .AsNoTracking()
            .CountAsync(cancellationToken)).Should().Be(1);
    }

    private static PropertyService CreateService(
        AppDbContext db,
        IAuditLogWriter? audit = null) =>
        new(
            new PropertyStore(db),
            new RentalManagement.Infrastructure.Persistence.Queries.PropertyQueries(db),
            new UnitOfWork(db),
            audit ?? new AuditLogWriter(db),
            TestMapper.Create(),
            new FixedTimeProvider(Now));

    private static IAuditLogWriter FailingAuditWriter()
    {
        var audit = new Mock<IAuditLogWriter>();
        audit.Setup(a => a.AddAsync(
                It.IsAny<string>(),
                It.IsAny<string>(),
                It.IsAny<string>(),
                It.IsAny<int?>(),
                It.IsAny<string?>(),
                It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("audit unavailable"));
        return audit.Object;
    }
}
