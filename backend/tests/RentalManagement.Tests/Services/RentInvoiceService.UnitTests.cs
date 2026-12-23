using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Invoices;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Dtos.Units;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services;

public sealed class RentInvoiceServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);

    private static async Task<(int PropertyId, int UnitId, int PrimaryTenantId, int CoSignerId)> SeedBaseAsync(AppDbContext db)
    {
        var prop = new Property
        {
            Name = "Harbor View",
            AddressLine1 = "10 Pier Rd",
            City = "Seattle",
            State = "WA",
            Zip = "98101",
            Country = "US"
        };
        db.Properties.Add(prop);
        await db.SaveChangesAsync();

        var unit = new Unit { PropertyId = prop.Id, UnitNumber = "4B", Rent = 2000m };
        var primary = new Tenant { FirstName = "Ada", LastName = "Lovelace", Email = "ada@test.local", NormalizedEmail = "ADA@TEST.LOCAL" };
        var cosigner = new Tenant { FirstName = "Grace", LastName = "Hopper", Email = "grace@test.local", NormalizedEmail = "GRACE@TEST.LOCAL" };
        db.Units.Add(unit);
        db.Tenants.AddRange(primary, cosigner);
        await db.SaveChangesAsync();

        return (prop.Id, unit.Id, primary.Id, cosigner.Id);
    }

    [Fact]
    public async Task MultiTenantLease_DerivesUnitOccupancy_AndSupportsCoSignerQueries()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var (_, unitId, primaryId, coSignerId) = await SeedBaseAsync(db);

        var time = new FixedTimeProvider(Now);
        var uow = new UnitOfWork(db);
        var audit = new AuditLogWriter(db);
        var mapper = TestMapper.Create();

        var unitQueries = new UnitQueries(db, time);
        var beforeLease = await unitQueries.GetByIdAsync(unitId, TestContext.Current.CancellationToken);
        beforeLease!.IsOccupied.Should().BeFalse();

        var leaseService = new LeaseService(
            new LeaseStore(db),
            new LeaseQueries(db, time),
            new UnitStore(db),
            new TenantStore(db),
            uow,
            audit,
            mapper,
            time);

        var created = await leaseService.CreateAsync(
            new LeaseCreateDto
            {
                UnitId = unitId,
                Tenants =
                [
                    new LeaseTenantInputDto { TenantId = primaryId, Role = LeaseTenantRole.Primary },
                    new LeaseTenantInputDto { TenantId = coSignerId, Role = LeaseTenantRole.CoSigner }
                ],
                StartDateUtc = Now.UtcDateTime.AddDays(-10),
                EndDateUtc = Now.UtcDateTime.AddDays(300),
                MonthlyRent = 2000m,
                SecurityDeposit = 2000m
            },
            "admin",
            TestContext.Current.CancellationToken);

        created.Tenants.Should().HaveCount(2);
        created.TenantId.Should().Be(primaryId);

        var afterLease = await unitQueries.GetByIdAsync(unitId, TestContext.Current.CancellationToken);
        afterLease!.IsOccupied.Should().BeTrue();

        var coSignerLeases = await leaseService.GetAllAsync(
            new PagedQuery(),
            tenantId: coSignerId,
            cancellationToken: TestContext.Current.CancellationToken);
        coSignerLeases.Total.Should().Be(1);
        coSignerLeases.Items[0].Id.Should().Be(created.Id);
    }

    [Fact]
    public async Task RentInvoiceLedger_AllocatesPayments_VoidReallocates_AndEnforcesIdempotency()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var (_, unitId, primaryId, _) = await SeedBaseAsync(db);

        var time = new FixedTimeProvider(Now);
        var uow = new UnitOfWork(db);
        var audit = new AuditLogWriter(db);
        var mapper = TestMapper.Create();
        var invoiceStore = new RentInvoiceStore(db);
        var invoiceQueries = new RentInvoiceQueries(db, time);

        var leaseService = new LeaseService(
            new LeaseStore(db),
            new LeaseQueries(db, time),
            new UnitStore(db),
            new TenantStore(db),
            uow,
            audit,
            mapper,
            time);

        var lease = await leaseService.CreateAsync(
            new LeaseCreateDto
            {
                UnitId = unitId,
                TenantId = primaryId,
                StartDateUtc = Now.UtcDateTime.AddDays(-15),
                EndDateUtc = Now.UtcDateTime.AddDays(300),
                MonthlyRent = 2000m,
                SecurityDeposit = 2000m
            },
            "admin",
            TestContext.Current.CancellationToken);

        var invoiceService = new RentInvoiceService(invoiceStore, invoiceQueries, new LeaseStore(db), uow, audit, time);
        var inv1 = await invoiceService.CreateAsync(
            new RentInvoiceCreateDto
            {
                LeaseId = lease.Id,
                Type = ChargeType.Rent,
                BillingPeriodStart = new DateOnly(2026, 6, 1),
                BillingPeriodEnd = new DateOnly(2026, 6, 30),
                DueDate = new DateOnly(2026, 6, 1),
                Amount = 2000m,
                Description = "June Rent"
            },
            "admin",
            TestContext.Current.CancellationToken);

        var inv2 = await invoiceService.CreateAsync(
            new RentInvoiceCreateDto
            {
                LeaseId = lease.Id,
                Type = ChargeType.LateFee,
                BillingPeriodStart = new DateOnly(2026, 6, 1),
                BillingPeriodEnd = new DateOnly(2026, 6, 30),
                DueDate = new DateOnly(2026, 6, 10),
                Amount = 100m,
                Description = "Late fee"
            },
            "admin",
            TestContext.Current.CancellationToken);

        var paymentService = new PaymentService(
            new PaymentStore(db),
            new PaymentQueries(db),
            new LeaseStore(db),
            invoiceStore,
            new IdempotencyStore(db),
            uow,
            audit,
            mapper,
            time);

        var paymentDto = new PaymentCreateDto
        {
            LeaseId = lease.Id,
            InvoiceId = inv2.Id,
            Amount = 100m,
            Method = PaymentMethod.Card,
            Reference = "IDEM-1"
        };

        var p1 = await paymentService.CreateAsync(paymentDto, "admin", "key-abc", TestContext.Current.CancellationToken);
        var p2 = await paymentService.CreateAsync(paymentDto, "admin", "key-abc", TestContext.Current.CancellationToken);
        p2.Id.Should().Be(p1.Id);
        p1.AllocatedAmount.Should().Be(100m);

        var conflictAct = () => paymentService.CreateAsync(
            new PaymentCreateDto { LeaseId = lease.Id, Amount = 999m, Method = PaymentMethod.Cash },
            "admin",
            "key-abc",
            TestContext.Current.CancellationToken);
        await conflictAct.Should().ThrowAsync<InvalidOperationException>();

        var inv2Latest = await invoiceQueries.GetByIdAsync(inv2.Id, TestContext.Current.CancellationToken);
        var voided = await invoiceService.VoidAsync(inv2.Id, new RentInvoiceVoidDto { ConcurrencyStamp = inv2Latest!.ConcurrencyStamp }, "admin", TestContext.Current.CancellationToken);
        voided!.Status.Should().Be(InvoiceStatus.Void);

        var balance = await invoiceService.GetLeaseBalanceAsync(lease.Id, TestContext.Current.CancellationToken);
        balance.TotalCharged.Should().Be(2000m);
        balance.TotalPaid.Should().Be(100m);
        balance.BalanceDue.Should().Be(1900m);

        var inv1Refreshed = await invoiceService.GetByIdAsync(inv1.Id, TestContext.Current.CancellationToken);
        inv1Refreshed!.Status.Should().Be(InvoiceStatus.PartiallyPaid);
        inv1Refreshed.AmountPaid.Should().Be(100m);
    }

    [Fact]
    public async Task OptimisticConcurrency_ThrowsDbUpdateConcurrencyException_OnStaleStamp()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var (propId, unitId, primaryId, _) = await SeedBaseAsync(db);

        var time = new FixedTimeProvider(Now);
        var uow = new UnitOfWork(db);
        var audit = new AuditLogWriter(db);
        var mapper = TestMapper.Create();

        var unitService = new UnitService(
            new UnitStore(db),
            new UnitQueries(db, time),
            new PropertyStore(db),
            uow,
            audit,
            mapper,
            time);

        var unit = await unitService.GetByIdAsync(unitId, TestContext.Current.CancellationToken);
        var updated = await unitService.UpdateAsync(
            unitId,
            new UnitUpdateDto
            {
                PropertyId = propId,
                UnitNumber = "4B-1",
                Bedrooms = 2,
                Bathrooms = 1,
                Rent = 2100m,
                SizeSqFt = 900,
                ConcurrencyStamp = unit!.ConcurrencyStamp
            },
            "admin",
            TestContext.Current.CancellationToken);
        updated!.ConcurrencyStamp.Should().NotBe(unit.ConcurrencyStamp);

        var staleUpdate = () => unitService.UpdateAsync(
            unitId,
            new UnitUpdateDto
            {
                PropertyId = propId,
                UnitNumber = "4B-2",
                Bedrooms = 2,
                Bathrooms = 1,
                Rent = 2200m,
                SizeSqFt = 900,
                ConcurrencyStamp = unit.ConcurrencyStamp
            },
            "admin",
            TestContext.Current.CancellationToken);

        await staleUpdate.Should().ThrowAsync<DbUpdateConcurrencyException>();
        db.ChangeTracker.Clear();

        var leaseService = new LeaseService(
            new LeaseStore(db),
            new LeaseQueries(db, time),
            new UnitStore(db),
            new TenantStore(db),
            uow,
            audit,
            mapper,
            time);

        var lease = await leaseService.CreateAsync(
            new LeaseCreateDto
            {
                UnitId = unitId,
                TenantId = primaryId,
                StartDateUtc = Now.UtcDateTime.AddDays(-5),
                EndDateUtc = Now.UtcDateTime.AddDays(360),
                MonthlyRent = 2100m,
                SecurityDeposit = 2100m
            },
            "admin",
            TestContext.Current.CancellationToken);

        var staleLeaseUpdate = () => leaseService.UpdateAsync(
            lease.Id,
            new LeaseUpdateDto
            {
                UnitId = unitId,
                TenantId = primaryId,
                StartDateUtc = lease.StartDateUtc,
                EndDateUtc = lease.EndDateUtc,
                MonthlyRent = 2150m,
                SecurityDeposit = 2100m,
                IsActive = true,
                ConcurrencyStamp = Guid.NewGuid()
            },
            "admin",
            TestContext.Current.CancellationToken);

        await staleLeaseUpdate.Should().ThrowAsync<DbUpdateConcurrencyException>();
        db.ChangeTracker.Clear();
    }

    [Fact]
    public async Task RentInvoiceQueries_FiltersSortsAndProjectsCodes()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var (propId, unitId, primaryId, _) = await SeedBaseAsync(db);

        var time = new FixedTimeProvider(Now);
        var uow = new UnitOfWork(db);
        var audit = new AuditLogWriter(db);
        var mapper = TestMapper.Create();

        var leaseService = new LeaseService(
            new LeaseStore(db),
            new LeaseQueries(db, time),
            new UnitStore(db),
            new TenantStore(db),
            uow,
            audit,
            mapper,
            time);

        var lease = await leaseService.CreateAsync(
            new LeaseCreateDto
            {
                UnitId = unitId,
                TenantId = primaryId,
                StartDateUtc = Now.UtcDateTime.AddDays(-60),
                EndDateUtc = Now.UtcDateTime.AddDays(300),
                MonthlyRent = 2000m,
                SecurityDeposit = 2000m
            },
            "admin",
            TestContext.Current.CancellationToken);

        var invoiceService = new RentInvoiceService(
            new RentInvoiceStore(db),
            new RentInvoiceQueries(db, time),
            new LeaseStore(db),
            uow,
            audit,
            time);

        var overdue = await invoiceService.CreateAsync(
            new RentInvoiceCreateDto
            {
                LeaseId = lease.Id,
                Type = ChargeType.Rent,
                BillingPeriodStart = new DateOnly(2026, 5, 1),
                BillingPeriodEnd = new DateOnly(2026, 5, 31),
                DueDate = new DateOnly(2026, 5, 5),
                Amount = 2000m,
                Description = "May Rent"
            },
            "admin",
            TestContext.Current.CancellationToken);

        await invoiceService.CreateAsync(
            new RentInvoiceCreateDto
            {
                LeaseId = lease.Id,
                Type = ChargeType.LateFee,
                BillingPeriodStart = new DateOnly(2026, 6, 1),
                BillingPeriodEnd = new DateOnly(2026, 6, 30),
                DueDate = new DateOnly(2026, 7, 1),
                Amount = 150m,
                Description = "Late Fee"
            },
            "admin",
            TestContext.Current.CancellationToken);

        var queries = new RentInvoiceQueries(db, time);

        var filtered = await queries.GetPagedAsync(
            new PagedQuery { Search = "Ada", SortDir = "asc" },
            new RentInvoiceFilter(lease.Id, propId, primaryId, InvoiceStatus.Open, ChargeType.Rent, OverdueOnly: true),
            TestContext.Current.CancellationToken);
        filtered.Items.Should().ContainSingle();
        filtered.Items[0].Code.Should().StartWith("INV-");
        filtered.Items[0].LeaseCode.Should().StartWith("LSE-");

        var byAmountAsc = await queries.GetPagedAsync(
            new PagedQuery { SortBy = "amount", SortDir = "asc" },
            null,
            TestContext.Current.CancellationToken);
        byAmountAsc.Items.Select(x => x.Amount).Should().ContainInOrder(150m, 2000m);

        var byAmountDesc = await queries.GetPagedAsync(
            new PagedQuery { SortBy = "amount", SortDir = "desc" },
            null,
            TestContext.Current.CancellationToken);
        byAmountDesc.Items.Select(x => x.Amount).Should().ContainInOrder(2000m, 150m);

        var byDueAsc = await queries.GetPagedAsync(
            new PagedQuery { SortBy = "dueDate", SortDir = "asc" },
            null,
            TestContext.Current.CancellationToken);
        byDueAsc.Items[0].Id.Should().Be(overdue.Id);

        var byDueDesc = await queries.GetPagedAsync(
            new PagedQuery { SortBy = "dueDate", SortDir = "desc" },
            null,
            TestContext.Current.CancellationToken);
        byDueDesc.Items[1].Id.Should().Be(overdue.Id);

        var fetched = await queries.GetByIdAsync(overdue.Id, TestContext.Current.CancellationToken);
        fetched.Should().NotBeNull();
        (await queries.GetByIdAsync(99999, TestContext.Current.CancellationToken)).Should().BeNull();

        var invalidSort = () => queries.GetPagedAsync(
            new PagedQuery { SortBy = "invalid" },
            null,
            TestContext.Current.CancellationToken);
        await invalidSort.Should().ThrowAsync<ArgumentException>();
    }

    [Fact]
    public async Task Ledger_PreservesExplicitSelection_RotatesStamp_AndKeepsVoidLedgerMode()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var (propId, unitId, primaryId, coSignerId) = await SeedBaseAsync(db);

        var time = new FixedTimeProvider(Now);
        var uow = new UnitOfWork(db);
        var audit = new AuditLogWriter(db);
        var mapper = TestMapper.Create();

        var leaseService = new LeaseService(
            new LeaseStore(db),
            new LeaseQueries(db, time),
            new UnitStore(db),
            new TenantStore(db),
            uow,
            audit,
            mapper,
            time);

        // Reject invalid role and multiple primary tenants
        var invalidRole = () => leaseService.CreateAsync(
            new LeaseCreateDto
            {
                UnitId = unitId,
                Tenants = [new LeaseTenantInputDto { TenantId = primaryId, Role = (LeaseTenantRole)99 }],
                StartDateUtc = Now.UtcDateTime,
                EndDateUtc = Now.UtcDateTime.AddDays(30),
                MonthlyRent = 1000m,
                SecurityDeposit = 1000m
            },
            "admin",
            TestContext.Current.CancellationToken);
        await invalidRole.Should().ThrowAsync<ArgumentException>().WithMessage("*role*");

        var multiPrimary = () => leaseService.CreateAsync(
            new LeaseCreateDto
            {
                UnitId = unitId,
                Tenants =
                [
                    new LeaseTenantInputDto { TenantId = primaryId, Role = LeaseTenantRole.Primary },
                    new LeaseTenantInputDto { TenantId = coSignerId, Role = LeaseTenantRole.Primary }
                ],
                StartDateUtc = Now.UtcDateTime,
                EndDateUtc = Now.UtcDateTime.AddDays(30),
                MonthlyRent = 1000m,
                SecurityDeposit = 1000m
            },
            "admin",
            TestContext.Current.CancellationToken);
        await multiPrimary.Should().ThrowAsync<ArgumentException>().WithMessage("*primary*");

        var lease = await leaseService.CreateAsync(
            new LeaseCreateDto
            {
                UnitId = unitId,
                TenantId = primaryId,
                StartDateUtc = Now.UtcDateTime.AddDays(-20),
                EndDateUtc = Now.UtcDateTime.AddDays(300),
                MonthlyRent = 1000m,
                SecurityDeposit = 1000m
            },
            "admin",
            TestContext.Current.CancellationToken);

        var invoiceStore = new RentInvoiceStore(db);
        var invoiceQueries = new RentInvoiceQueries(db, time);
        var invoiceService = new RentInvoiceService(invoiceStore, invoiceQueries, new LeaseStore(db), uow, audit, time);

        var invA = await invoiceService.CreateAsync(
            new RentInvoiceCreateDto
            {
                LeaseId = lease.Id,
                Type = ChargeType.Rent,
                BillingPeriodStart = new DateOnly(2026, 6, 1),
                BillingPeriodEnd = new DateOnly(2026, 6, 30),
                DueDate = new DateOnly(2026, 6, 5),
                Amount = 1000m
            },
            "admin",
            TestContext.Current.CancellationToken);

        var invB = await invoiceService.CreateAsync(
            new RentInvoiceCreateDto
            {
                LeaseId = lease.Id,
                Type = ChargeType.LateFee,
                BillingPeriodStart = new DateOnly(2026, 6, 1),
                BillingPeriodEnd = new DateOnly(2026, 6, 30),
                DueDate = new DateOnly(2026, 6, 10),
                Amount = 100m
            },
            "admin",
            TestContext.Current.CancellationToken);

        var paymentService = new PaymentService(
            new PaymentStore(db),
            new PaymentQueries(db),
            new LeaseStore(db),
            invoiceStore,
            new IdempotencyStore(db),
            uow,
            audit,
            mapper,
            time);

        // Explicit invalid invoice ID fails
        var missingInv = () => paymentService.CreateAsync(
            new PaymentCreateDto { LeaseId = lease.Id, InvoiceId = 99999, Amount = 100m, Method = PaymentMethod.Cash },
            "admin",
            cancellationToken: TestContext.Current.CancellationToken);
        await missingInv.Should().ThrowAsync<ArgumentException>();

        // Pay invB explicitly while invA is still open
        await paymentService.CreateAsync(
            new PaymentCreateDto { LeaseId = lease.Id, InvoiceId = invB.Id, Amount = 100m, Method = PaymentMethod.Card },
            "admin",
            cancellationToken: TestContext.Current.CancellationToken);

        // ConcurrencyStamp of invB rotated when it became Paid
        var invBAfterPay = await invoiceQueries.GetByIdAsync(invB.Id, TestContext.Current.CancellationToken);
        invBAfterPay!.Status.Should().Be(InvoiceStatus.Paid);
        invBAfterPay.ConcurrencyStamp.Should().NotBe(invB.ConcurrencyStamp);

        // Creating another invoice triggers reallocation, preserving explicit selection on invB!
        var invC = await invoiceService.CreateAsync(
            new RentInvoiceCreateDto
            {
                LeaseId = lease.Id,
                Type = ChargeType.Utility,
                BillingPeriodStart = new DateOnly(2026, 6, 1),
                BillingPeriodEnd = new DateOnly(2026, 6, 30),
                DueDate = new DateOnly(2026, 6, 15),
                Amount = 50m
            },
            "admin",
            TestContext.Current.CancellationToken);

        var invBAfterRebuild = await invoiceQueries.GetByIdAsync(invB.Id, TestContext.Current.CancellationToken);
        invBAfterRebuild!.Status.Should().Be(InvoiceStatus.Paid);
        var invAAfterRebuild = await invoiceQueries.GetByIdAsync(invA.Id, TestContext.Current.CancellationToken);
        invAAfterRebuild!.Status.Should().Be(InvoiceStatus.Open);

        // Void invB -> BalanceDue must be 0
        var voidB = await invoiceService.VoidAsync(invB.Id, new RentInvoiceVoidDto { ConcurrencyStamp = invBAfterRebuild.ConcurrencyStamp }, "admin", TestContext.Current.CancellationToken);
        voidB!.Status.Should().Be(InvoiceStatus.Void);
        var voidBRead = await invoiceQueries.GetByIdAsync(invB.Id, TestContext.Current.CancellationToken);
        voidBRead!.BalanceDue.Should().Be(0m);

        // Void remaining invoices (invA, invC) -> summary stays in ledger mode (0 overdue/pending, not accrual fallback)
        var invACurr = await invoiceQueries.GetByIdAsync(invA.Id, TestContext.Current.CancellationToken);
        await invoiceService.VoidAsync(invA.Id, new RentInvoiceVoidDto { ConcurrencyStamp = invACurr!.ConcurrencyStamp }, "admin", TestContext.Current.CancellationToken);
        var invCCurr = await invoiceQueries.GetByIdAsync(invC.Id, TestContext.Current.CancellationToken);
        await invoiceService.VoidAsync(invC.Id, new RentInvoiceVoidDto { ConcurrencyStamp = invCCurr!.ConcurrencyStamp }, "admin", TestContext.Current.CancellationToken);

        var summary = await new PaymentQueries(db).GetSummaryAsync(
            new PaymentFilter(LeaseId: lease.Id, ToUtc: Now.UtcDateTime),
            TestContext.Current.CancellationToken);
        summary.Pending.Should().Be(0m);
        summary.Overdue.Should().Be(0m);
    }
}
