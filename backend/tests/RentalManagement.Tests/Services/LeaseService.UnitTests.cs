using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services;

public class LeaseServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
    private static readonly DateTime NowUtc = Now.UtcDateTime;

    private const string Actor = "unittest";

    [Fact]
    public async Task CreateAsync_AddsLease_WhenValid()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedUnitAndTenantAsync(database.Db);
        var service = CreateService(database.Db);
        var dto = new LeaseCreateDto
        {
            UnitId = 1,
            TenantId = 1,
            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6),
            MonthlyRent = 1000,
            SecurityDeposit = 500
        };

        var result = await service.CreateAsync(
            dto, Actor, TestContext.Current.CancellationToken);

        result.Id.Should().BePositive();
        result.UnitId.Should().Be(1);
        result.TenantId.Should().Be(1);
        result.StoredIsActive.Should().BeTrue();
        result.IsActive.Should().BeTrue("start == now is inside the active window");

        var persisted = await database.Db.Leases
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.IsActive.Should().BeTrue();
        persisted.MonthlyRent.Should().Be(1000m);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Created");
        audit.EntityName.Should().Be(nameof(Lease));
        audit.EntityId.Should().Be(result.Id);
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenUnitMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);
        var dto = new LeaseCreateDto
        {
            UnitId = 99,
            TenantId = 1,
            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6)
        };

        var act = () => service.CreateAsync(dto, Actor);

        await act.Should().ThrowAsync<ArgumentException>().WithMessage("Unit does not exist.");
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenOverlap()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedUnitAndTenantAsync(database.Db);
        database.Db.Leases.Add(new Lease
        {
            Id = 1,
            UnitId = 1,

            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6),
            IsActive = true
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);
        var dto = new LeaseCreateDto
        {
            UnitId = 1,
            TenantId = 1,
            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6)
        };

        var act = () => service.CreateAsync(dto, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Unit already has an active overlapping lease.");
        (await database.Db.Leases
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(1);
    }

    [Fact]
    public async Task CreateAsync_ConcurrentRequests_DoNotCreateOverlappingLeases()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        var databasePath = Path.Combine(
            Path.GetTempPath(), $"lease-concurrency-{Guid.NewGuid():N}.db");
        var connectionString = $"Data Source={databasePath};Default Timeout=30";
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseSqlite(connectionString)
                .Options;

            await using (var setup = new AppDbContext(options))
            {
                await setup.Database.EnsureCreatedAsync(cancellationToken);
                setup.Properties.Add(new Property
                {
                    Id = 1,
                    Name = "Property",
                    AddressLine1 = "1 Main St",
                    City = "City",
                    State = "ST",
                    Zip = "00000",
                    Country = "US"
                });
                setup.Units.Add(new Unit
                {
                    Id = 1,
                    PropertyId = 1,
                    UnitNumber = "101",
                    Bedrooms = 1,
                    Bathrooms = 1,
                    Rent = 100,
                    SizeSqFt = 500
                });
                setup.Tenants.Add(new Tenant
                {
                    Id = 1,
                    FirstName = "Test",
                    LastName = "Tenant",
                    Email = "tenant@test.com",
                    NormalizedEmail = "TENANT@TEST.COM"
                });
                await setup.SaveChangesAsync(cancellationToken);
            }

            var dto = new LeaseCreateDto
            {
                UnitId = 1,
                TenantId = 1,
                StartDateUtc = NowUtc,
                EndDateUtc = NowUtc.AddMonths(6)
            };
            var start = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var requests = Enumerable.Range(0, 2).Select(async _ =>
            {
                await start.Task;
                await using var db = new AppDbContext(options);
                var service = CreateService(db);

                try
                {
                    await service.CreateAsync(dto, Actor);
                    return true;
                }
                catch (InvalidOperationException exception)
                    when (exception.Message == "Unit already has an active overlapping lease.")
                {
                    return false;
                }
            }).ToArray();

            start.SetResult();
            var created = await Task.WhenAll(requests);

            created.Count(succeeded => succeeded).Should().Be(1);
            await using var verification = new AppDbContext(options);
            (await verification.Leases
                .CountAsync(cancellationToken)).Should().Be(1);
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            File.Delete(databasePath);
        }
    }

    [Fact]
    public async Task UpdateAsync_ReturnsNull_WhenNotFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var result = await CreateService(database.Db).UpdateAsync(
            999,
            new LeaseUpdateDto
            {
                UnitId = 1,
                TenantId = 1,
                StartDateUtc = NowUtc,
                EndDateUtc = NowUtc.AddMonths(6)
            },
            Actor,
            TestContext.Current.CancellationToken);

        result.Should().BeNull();
    }

    [Fact]
    public async Task UpdateAsync_PersistsIsActive()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedUnitAndTenantAsync(database.Db);
        database.Db.Leases.Add(new Lease
        {
            Id = 12,
            UnitId = 1,

            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6),
            IsActive = true
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);
        var dto = new LeaseUpdateDto
        {
            UnitId = 1,
            TenantId = 1,
            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6),
            IsActive = false
        };

        var result = await service.UpdateAsync(
            12, dto, Actor, TestContext.Current.CancellationToken);

        result.Should().NotBeNull();
        result!.StoredIsActive.Should().BeFalse();
        result.IsActive.Should().BeFalse();
        result.UpdatedAtUtc.Should().Be(NowUtc);

        var persisted = await database.Db.Leases
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.IsActive.Should().BeFalse();
        persisted.TerminatedAtUtc.Should().Be(NowUtc);
    }

    [Fact]
    public async Task ToggleActiveAsync_DeactivatesAndStampsTermination()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        database.Db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "Test",
            LastName = "Tenant",
            Email = "tenant@test.com",
            NormalizedEmail = "TENANT@TEST.COM"
        });
        database.Db.Units.Add(new Unit
        {
            Id = 1,
            PropertyId = 1,
            UnitNumber = "1"
        });
        database.Db.Properties.Add(new Property
        {
            Id = 1,
            Name = "P",
            AddressLine1 = "1",
            City = "C",
            State = "S",
            Zip = "Z",
            Country = "X"
        });
        database.Db.Leases.Add(new Lease
        {
            Id = 20,
            UnitId = 1,

            IsActive = true,
            StartDateUtc = NowUtc.AddMonths(-2),
            EndDateUtc = NowUtc.AddMonths(4)
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var result = await service.ToggleActiveAsync(
            20, Actor, TestContext.Current.CancellationToken);

        result.Should().NotBeNull();
        result!.StoredIsActive.Should().BeFalse();
        result.IsActive.Should().BeFalse();

        var persisted = await database.Db.Leases
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.IsActive.Should().BeFalse();
        persisted.TerminatedAtUtc.Should().Be(NowUtc);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Deactivated");
        audit.EntityId.Should().Be(20);
    }

    [Fact]
    public async Task ToggleActiveAsync_ActivatesAndClearsTermination()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedLeaseGraph(database.Db);
        database.Db.Leases.Add(new Lease
        {
            Id = 21,
            UnitId = 1,

            IsActive = false,
            StartDateUtc = NowUtc.AddDays(30),
            EndDateUtc = NowUtc.AddDays(395),
            TerminatedAtUtc = NowUtc.AddDays(-5)
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var result = await service.ToggleActiveAsync(
            21, Actor, TestContext.Current.CancellationToken);

        result.Should().NotBeNull();
        result!.StoredIsActive.Should().BeTrue();
        // Future lease: computed IsActive stays false — this is the PR #99
        // symptom. The stored flag (badge source after the frontend fix) flips.
        result.IsActive.Should().BeFalse();

        var persisted = await database.Db.Leases
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.IsActive.Should().BeTrue();
        persisted.TerminatedAtUtc.Should().BeNull();

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Activated");
        audit.EntityId.Should().Be(21);
    }

    [Fact]
    public async Task ToggleActiveAsync_Throws_WhenActivationOverlapsAnotherActiveLease()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedLeaseGraph(database.Db);
        database.Db.Tenants.Add(new Tenant
        {
            Id = 2,
            FirstName = "Other",
            LastName = "Tenant",
            Email = "other@test.com",
            NormalizedEmail = "OTHER@TEST.COM"
        });
        var start = NowUtc.AddMonths(-1);
        database.Db.Leases.AddRange(
            new Lease
            {
                Id = 22,
                UnitId = 1,

                IsActive = true,
                StartDateUtc = start,
                EndDateUtc = start.AddMonths(6)
            ,
                LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
            },
            new Lease
            {
                Id = 23,
                UnitId = 1,

                IsActive = false,
                StartDateUtc = start,
                EndDateUtc = start.AddMonths(6)
            ,
                LeaseTenants = [new LeaseTenant { TenantId = 2, Role = LeaseTenantRole.Primary }]
            });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.ToggleActiveAsync(
            23, Actor, TestContext.Current.CancellationToken);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Unit already has an active overlapping lease.");
        var persisted = await database.Db.Leases
            .AsNoTracking()
            .SingleAsync(l => l.Id == 23, TestContext.Current.CancellationToken);
        persisted.IsActive.Should().BeFalse();
    }

    [Fact]
    public async Task DeleteAsync_Removes_WhenFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedLeaseGraph(database.Db);
        database.Db.Leases.Add(new Lease
        {
            Id = 50,
            UnitId = 1,

            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6)
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var deleted = await service.DeleteAsync(
            50, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeTrue();
        (await database.Db.Leases
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Deleted");
        audit.EntityId.Should().Be(50);
    }

    [Fact]
    public async Task DeleteAsync_Throws_WhenLeaseHasPayments()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedLeaseGraph(database.Db);
        database.Db.Leases.Add(new Lease
        {
            Id = 51,
            UnitId = 1,

            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6)
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        database.Db.Payments.Add(new Payment
        {
            Id = 1,
            LeaseId = 51,
            Amount = 100m,
            PaidOnUtc = NowUtc
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.DeleteAsync(51, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Cannot delete a lease with payment history.");
        (await database.Db.Leases
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(1);
    }

    [Fact]
    public async Task DeleteAsync_Throws_WhenLeaseHasAgreements()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedLeaseGraph(database.Db);
        database.Db.Leases.Add(new Lease
        {
            Id = 52,
            UnitId = 1,

            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6)
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        database.Db.LeaseAgreements.Add(new LeaseAgreement
        {
            Id = 1,
            LeaseId = 52,
            TenantId = 1,
            PropertyId = 1,
            UnitId = 1,
            PropertyName = "Property",
            PropertyAddressLine1 = "1 Main St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US",
            UnitNumber = "101",
            TenantName = "Test Tenant",
            TenantEmail = "tenant@test.com",
            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6),
            MonthlyRent = 1000m,
            SecurityDeposit = 500m,
            TermsText = "Terms",
            ContentSha256 = "abc",
            CreatedBy = Actor
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.DeleteAsync(52, Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Cannot delete a lease with lease agreements.");
    }

    [Fact]
    public async Task UpdateAsync_Throws_WhenChangingUnitOrTenantOnLeaseWithAgreements()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedLeaseGraph(database.Db);
        database.Db.Units.Add(new Unit
        {
            Id = 2,
            PropertyId = 1,
            UnitNumber = "102",
            Bedrooms = 1,
            Bathrooms = 1,
            Rent = 900,
            SizeSqFt = 450
        });
        database.Db.Leases.Add(new Lease
        {
            Id = 53,
            UnitId = 1,

            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6)
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        database.Db.LeaseAgreements.Add(new LeaseAgreement
        {
            Id = 2,
            LeaseId = 53,
            TenantId = 1,
            PropertyId = 1,
            UnitId = 1,
            PropertyName = "Property",
            PropertyAddressLine1 = "1 Main St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US",
            UnitNumber = "101",
            TenantName = "Test Tenant",
            TenantEmail = "tenant@test.com",
            StartDateUtc = NowUtc,
            EndDateUtc = NowUtc.AddMonths(6),
            MonthlyRent = 1000m,
            SecurityDeposit = 500m,
            TermsText = "Terms",
            ContentSha256 = "abc",
            CreatedBy = Actor
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.UpdateAsync(
            53,
            new LeaseUpdateDto
            {
                UnitId = 2,
                TenantId = 1,
                StartDateUtc = NowUtc,
                EndDateUtc = NowUtc.AddMonths(6),
                IsActive = true
            },
            Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Cannot change the unit or tenant on a lease with lease agreements.");
    }

    private static LeaseService CreateService(
        AppDbContext db,
        IAuditLogWriter? audit = null) =>
        new(
            new LeaseStore(db),
            new LeaseQueries(db, new FixedTimeProvider(Now)),
            new UnitStore(db),
            new TenantStore(db),
            new UnitOfWork(db),
            audit ?? new AuditLogWriter(db),
            TestMapper.Create(),
            new FixedTimeProvider(Now));

    private static async Task SeedUnitAndTenantAsync(AppDbContext db)
    {
        SeedLeaseGraph(db);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();
    }

    private static void SeedLeaseGraph(AppDbContext db)
    {
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Property",
            AddressLine1 = "1 Main St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US"
        });
        db.Units.Add(new Unit
        {
            Id = 1,
            PropertyId = 1,
            UnitNumber = "101",
            Bedrooms = 2,
            Bathrooms = 1,
            Rent = 1000,
            SizeSqFt = 500
        });
        db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "Test",
            LastName = "Tenant",
            Email = "tenant@test.com",
            NormalizedEmail = "TENANT@TEST.COM"
        });
    }
}
