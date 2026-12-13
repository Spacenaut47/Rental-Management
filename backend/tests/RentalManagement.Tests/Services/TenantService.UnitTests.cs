using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using RentalManagement.Application.Dtos.Tenants;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services.UnitTests;

public class TenantServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    private const string Actor = "unittest";

    [Fact]
    public async Task CreateAsync_AddsTenant_WhenEmailNotExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);
        var dto = new TenantCreateDto { FirstName = "John", LastName = "Doe", Email = "j@doe.com" };

        var result = await service.CreateAsync(
            dto, Actor, TestContext.Current.CancellationToken);

        result.Should().NotBeNull();
        result.Id.Should().BePositive();
        result.Email.Should().Be("j@doe.com");

        var persisted = await database.Db.Tenants
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.NormalizedEmail.Should().Be("J@DOE.COM");

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Created");
        audit.EntityName.Should().Be(nameof(Tenant));
        audit.EntityId.Should().Be(result.Id);
    }

    [Fact]
    public async Task CreateAsync_RollsBackTenant_WhenAuditWriteFails()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var service = CreateService(database.Db, FailingAuditWriter());
        var dto = new TenantCreateDto { FirstName = "Roll", LastName = "Back", Email = "rollback@test.com" };

        var act = () => service.CreateAsync(dto, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("audit unavailable");
        (await database.Db.Tenants
            .AsNoTracking()
            .CountAsync(cancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenEmailAlreadyExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        database.Db.Tenants.Add(new Tenant
        {
            FirstName = "Existing",
            LastName = "User",
            Email = "jane@test.com",
            NormalizedEmail = "JANE@TEST.COM"
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);
        var dto = new TenantCreateDto { FirstName = "Jane", LastName = "Smith", Email = "  jane@test.com  " };

        var act = () => service.CreateAsync(dto, Actor);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("A tenant with this email already exists.");
        (await database.Db.Tenants
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(1);
    }

    [Fact]
    public async Task UpdateAsync_ReturnsNull_WhenNotFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var result = await CreateService(database.Db).UpdateAsync(
            999,
            new TenantUpdateDto { FirstName = "X", LastName = "Y", Email = "x@y.com" },
            Actor,
            TestContext.Current.CancellationToken);

        result.Should().BeNull();
    }

    [Fact]
    public async Task UpdateAsync_Throws_WhenDuplicateEmail()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        database.Db.Tenants.AddRange(
            new Tenant
            {
                Id = 1,
                FirstName = "Old",
                LastName = "User",
                Email = "old@test.com",
                NormalizedEmail = "OLD@TEST.COM"
            },
            new Tenant
            {
                Id = 2,
                FirstName = "Other",
                LastName = "User",
                Email = "dup@test.com",
                NormalizedEmail = "DUP@TEST.COM"
            });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);
        var dto = new TenantUpdateDto { FirstName = "New", LastName = "User", Email = "dup@test.com" };

        var act = () => service.UpdateAsync(1, dto, Actor);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("A tenant with this email already exists.");
        var persisted = await database.Db.Tenants
            .AsNoTracking()
            .SingleAsync(t => t.Id == 1, TestContext.Current.CancellationToken);
        persisted.Email.Should().Be("old@test.com", "the failed update must roll back");
    }

    [Fact]
    public async Task UpdateAsync_UpdatesTenant_WhenValid()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        database.Db.Tenants.Add(new Tenant
        {
            Id = 3,
            FirstName = "Old",
            LastName = "Name",
            Email = "old@test.com",
            NormalizedEmail = "OLD@TEST.COM"
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);
        var dto = new TenantUpdateDto { FirstName = "New", LastName = "Name", Email = "old@test.com" };

        var result = await service.UpdateAsync(
            3, dto, Actor, TestContext.Current.CancellationToken);

        result.Should().NotBeNull();
        result!.FirstName.Should().Be("New");
        result.UpdatedAt.Should().Be(Now.UtcDateTime);

        var persisted = await database.Db.Tenants
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.FirstName.Should().Be("New");
        persisted.UpdatedAt.Should().Be(Now.UtcDateTime);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Updated");
        audit.EntityId.Should().Be(3);
    }

    [Fact]
    public async Task DeleteAsync_ReturnsFalse_WhenNotFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var result = await CreateService(database.Db).DeleteAsync(
            404, Actor, TestContext.Current.CancellationToken);

        result.Should().BeFalse();
    }

    [Fact]
    public async Task DeleteAsync_RemovesTenant_WhenFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        database.Db.Tenants.Add(new Tenant
        {
            Id = 5,
            FirstName = "Del",
            LastName = "Me",
            Email = "del@test.com",
            NormalizedEmail = "DEL@TEST.COM"
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var result = await service.DeleteAsync(
            5, Actor, TestContext.Current.CancellationToken);

        result.Should().BeTrue();
        (await database.Db.Tenants
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Deleted");
        audit.EntityId.Should().Be(5);
    }

    private static TenantService CreateService(
        AppDbContext db,
        IAuditLogWriter? audit = null) =>
        new(
            new TenantStore(db),
            new TenantQueries(db),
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
