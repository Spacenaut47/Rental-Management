using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services;

public class PaymentServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
    private static readonly DateTime NowUtc = Now.UtcDateTime;

    private const string Actor = "unittest";

    [Fact]
    public async Task CreateAsync_Succeeds_WhenLeaseExistsAndActive_AndAmountPositive()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedLeaseAsync(database.Db, leaseId: 1, isActive: true);
        var service = CreateService(database.Db);
        var dto = new PaymentCreateDto
        {
            LeaseId = 1,
            Amount = 500m,
            Method = PaymentMethod.Cash
        };

        var created = await service.CreateAsync(
            dto, Actor, cancellationToken: TestContext.Current.CancellationToken);

        created.Should().NotBeNull();
        created.Id.Should().BePositive();
        created.LeaseId.Should().Be(1);
        created.Amount.Should().Be(500m);
        created.PaidOnUtc.Should().Be(NowUtc, "PaidOnUtc defaults to the supplied TimeProvider");

        var persisted = await database.Db.Payments
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Amount.Should().Be(500m);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Created");
        audit.EntityName.Should().Be(nameof(Payment));
        audit.EntityId.Should().Be(created.Id);
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenLeaseMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var dto = new PaymentCreateDto { LeaseId = 99, Amount = 100m };

        var act = () => CreateService(database.Db).CreateAsync(dto, Actor);

        await act.Should().ThrowAsync<ArgumentException>().WithMessage("Lease does not exist.");
        (await database.Db.Payments
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task CreateAsync_AllowsPaymentOnInactiveLeaseForBackfill()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedLeaseAsync(database.Db, leaseId: 2, isActive: false);
        var service = CreateService(database.Db);
        var paidOn = NowUtc.AddDays(-10);
        var dto = new PaymentCreateDto { LeaseId = 2, Amount = 100m, PaidOnUtc = paidOn };

        var created = await service.CreateAsync(
            dto, Actor, cancellationToken: TestContext.Current.CancellationToken);

        created.Id.Should().BePositive();
        created.PaidOnUtc.Should().Be(paidOn);
        (await database.Db.Payments
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(1);
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenPaymentDateIsInTheFuture()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedLeaseAsync(database.Db, leaseId: 4, isActive: true);
        var dto = new PaymentCreateDto
        {
            LeaseId = 4,
            Amount = 100m,
            PaidOnUtc = NowUtc.AddDays(1)
        };

        var act = () => CreateService(database.Db).CreateAsync(dto, Actor);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("Payment date cannot be in the future.");
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenAmountNotPositive()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedLeaseAsync(database.Db, leaseId: 3, isActive: true);
        var dto = new PaymentCreateDto { LeaseId = 3, Amount = 0m };

        var act = () => CreateService(database.Db).CreateAsync(dto, Actor);

        await act.Should().ThrowAsync<ArgumentException>().WithMessage("Amount must be positive.");
    }

    [Fact]
    public async Task GetByIdAsync_ReturnsPaymentWithLeaseId()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedLeaseAsync(database.Db, leaseId: 4, isActive: true);
        database.Db.Payments.Add(new Payment
        {
            Id = 12,
            LeaseId = 4,
            Amount = 321.45m,
            Reference = "REF-12",
            PaidOnUtc = NowUtc
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var result = await CreateService(database.Db).GetByIdAsync(
            12, TestContext.Current.CancellationToken);

        result.Should().NotBeNull();
        result!.Id.Should().Be(12);
        result.LeaseId.Should().Be(4);
        result.Amount.Should().Be(321.45m);
        result.Reference.Should().Be("REF-12");
        database.Db.ChangeTracker.Entries<Payment>().Should().BeEmpty();
    }

    [Fact]
    public async Task GetTotalPaidAsync_ReturnsSum_OfPaymentsForLeaseOnly()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedLeaseAsync(database.Db, leaseId: 5, isActive: true);
        database.Db.Leases.Add(new Lease
        {
            Id = 9,
            UnitId = 1,
            IsActive = true,
            StartDateUtc = NowUtc.AddDays(-1),
            EndDateUtc = NowUtc.AddDays(30),
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        database.Db.Payments.AddRange(
            new Payment { Id = 1, LeaseId = 5, Amount = 100m, PaidOnUtc = NowUtc },
            new Payment { Id = 2, LeaseId = 5, Amount = 250.75m, PaidOnUtc = NowUtc },
            new Payment { Id = 3, LeaseId = 9, Amount = 50m, PaidOnUtc = NowUtc });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var total = await CreateService(database.Db).GetTotalPaidAsync(
            5, TestContext.Current.CancellationToken);

        total.Should().Be(350.75m);
    }

    [Fact]
    public async Task UpdateAsync_ChangesAmount_AndWritesAudit()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedLeaseAsync(database.Db, leaseId: 5, isActive: true);
        database.Db.Payments.Add(new Payment
        {
            Id = 8,
            LeaseId = 5,
            Amount = 100m,
            PaidOnUtc = NowUtc
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);
        var dto = new PaymentUpdateDto { Amount = 250m };

        var updated = await service.UpdateAsync(
            8, dto, Actor, TestContext.Current.CancellationToken);

        updated.Should().NotBeNull();
        updated!.Amount.Should().Be(250m);

        var persisted = await database.Db.Payments
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Amount.Should().Be(250m);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Updated");
        audit.EntityId.Should().Be(8);
    }

    [Fact]
    public async Task DeleteAsync_RemovesPayment_WhenFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        await SeedLeaseAsync(database.Db, leaseId: 5, isActive: true);
        database.Db.Payments.Add(new Payment
        {
            Id = 9,
            LeaseId = 5,
            Amount = 10m,
            PaidOnUtc = NowUtc
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        (await service.DeleteAsync(
            9, Actor, TestContext.Current.CancellationToken)).Should().BeTrue();
        (await database.Db.Payments
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Deleted");
        audit.EntityId.Should().Be(9);
    }

    private static PaymentService CreateService(
        AppDbContext db,
        IAuditLogWriter? audit = null) =>
        new(
            new PaymentStore(db),
            new PaymentQueries(db),
            new LeaseStore(db),
            new RentInvoiceStore(db),
            new IdempotencyStore(db),
            new UnitOfWork(db),
            audit ?? new AuditLogWriter(db),
            TestMapper.Create(),
            new FixedTimeProvider(Now));

    private static async Task SeedLeaseAsync(AppDbContext db, int leaseId, bool isActive)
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
            Bedrooms = 1,
            Bathrooms = 1,
            Rent = 100,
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
        db.Leases.Add(new Lease
        {
            Id = leaseId,
            UnitId = 1,
            IsActive = isActive,
            StartDateUtc = NowUtc.AddMonths(-1),
            EndDateUtc = NowUtc.AddMonths(11),
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();
    }
}
