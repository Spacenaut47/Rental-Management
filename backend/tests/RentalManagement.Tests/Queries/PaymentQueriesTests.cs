using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using Xunit;

namespace RentalManagement.Tests.Queries;

public sealed class PaymentQueriesTests : IAsyncLifetime
{
    private readonly SqliteConnection _connection = new("DataSource=:memory:");
    private AppDbContext _db = null!;

    public async ValueTask InitializeAsync()
    {
        await _connection.OpenAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(_connection)
            .Options;
        _db = new AppDbContext(options);
        await _db.Database.EnsureCreatedAsync();

        var prop = new Property
        {
            Name = "Oakwood",
            AddressLine1 = "100 Oak",
            City = "Austin",
            State = "TX",
            Zip = "78701",
            Country = "US"
        };
        _db.Properties.Add(prop);
        await _db.SaveChangesAsync();

        var unit = new Unit { PropertyId = prop.Id, UnitNumber = "1A", Rent = 1500m };
        var tenant = new Tenant { FirstName = "Ada", LastName = "Lovelace", Email = "ada@test.local" };
        _db.Units.Add(unit);
        _db.Tenants.Add(tenant);
        await _db.SaveChangesAsync();

        var now = new DateTime(2026, 6, 15, 12, 0, 0, DateTimeKind.Utc);
        var lease = new Lease
        {
            UnitId = unit.Id,
            StartDateUtc = new DateTime(2026, 6, 1, 0, 0, 0, DateTimeKind.Utc),
            EndDateUtc = new DateTime(2027, 6, 1, 0, 0, 0, DateTimeKind.Utc),
            MonthlyRent = 1500m,
            SecurityDeposit = 1500m,
            IsActive = true,
            LeaseTenants = new List<LeaseTenant> { new() { TenantId = tenant.Id, Role = LeaseTenantRole.Primary } }
        };
        _db.Leases.Add(lease);
        await _db.SaveChangesAsync();

        _db.Payments.AddRange(
            new Payment
            {
                LeaseId = lease.Id,
                Amount = 1000m,
                Method = PaymentMethod.BankTransfer,
                PaidOnUtc = new DateTime(2026, 6, 2, 10, 0, 0, DateTimeKind.Utc),
                Reference = "REF-100",
                Notes = "Partial rent"
            },
            new Payment
            {
                LeaseId = lease.Id,
                Amount = 500m,
                Method = PaymentMethod.Card,
                PaidOnUtc = new DateTime(2026, 6, 3, 10, 0, 0, DateTimeKind.Utc),
                Reference = "REF-200",
                Notes = "Balance"
            });
        await _db.SaveChangesAsync();
    }

    public async ValueTask DisposeAsync()
    {
        await _db.DisposeAsync();
        await _connection.DisposeAsync();
    }

    [Fact]
    public async Task GetPagedAsync_FiltersAndSortsPortfolioPayments()
    {
        var queries = new PaymentQueries(_db);
        var propId = await _db.Properties.Select(p => p.Id).FirstAsync(cancellationToken: TestContext.Current.CancellationToken);
        var leaseId = await _db.Leases.Select(l => l.Id).FirstAsync(cancellationToken: TestContext.Current.CancellationToken);
        var tenantId = await _db.Tenants.Select(t => t.Id).FirstAsync(cancellationToken: TestContext.Current.CancellationToken);

        var all = await queries.GetPagedAsync(new PagedQuery { SortBy = "amount", SortDir = "asc" }, cancellationToken: TestContext.Current.CancellationToken);
        all.Total.Should().Be(2);
        all.Items.Select(i => i.Amount).Should().ContainInOrder(500m, 1000m);

        var filtered = await queries.GetPagedAsync(new PagedQuery { Search = "REF-100", SortBy = "paidOnUtc", SortDir = "desc" }, new PaymentFilter(propId, leaseId, tenantId, PaymentMethod.BankTransfer, new DateTime(2026, 6, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2026, 6, 30, 23, 59, 59, DateTimeKind.Utc)), TestContext.Current.CancellationToken);
        filtered.Total.Should().Be(1);
        filtered.Items[0].Reference.Should().Be("REF-100");
    }

    [Fact]
    public async Task GetSummaryAsync_ComputesCollectedAndAccruedBalances()
    {
        var queries = new PaymentQueries(_db);
        var propId = await _db.Properties.Select(p => p.Id).FirstAsync(cancellationToken: TestContext.Current.CancellationToken);
        var leaseId = await _db.Leases.Select(l => l.Id).FirstAsync(cancellationToken: TestContext.Current.CancellationToken);
        var tenantId = await _db.Tenants.Select(t => t.Id).FirstAsync(cancellationToken: TestContext.Current.CancellationToken);

        var juneSummary = await queries.GetSummaryAsync(new PaymentFilter(propId, leaseId, tenantId, ToUtc: new DateTime(2026, 6, 15, 23, 59, 59, DateTimeKind.Utc)), TestContext.Current.CancellationToken);
        juneSummary.Collected.Should().Be(1500m);
        juneSummary.PaymentCount.Should().Be(2);
        juneSummary.Pending.Should().Be(0m);
        juneSummary.Overdue.Should().Be(0m);

        var julySummary = await queries.GetSummaryAsync(new PaymentFilter(propId, leaseId, tenantId, ToUtc: new DateTime(2026, 7, 15, 23, 59, 59, DateTimeKind.Utc)), TestContext.Current.CancellationToken);
        julySummary.Overdue.Should().Be(1500m);
    }

    [Fact]
    public async Task GetPagedAsync_IncludesFinalSubMillisecondOfDay()
    {
        var leaseId = await _db.Leases.Select(l => l.Id).FirstAsync(cancellationToken: TestContext.Current.CancellationToken);
        var finalTick = new DateTime(2026, 6, 30, 23, 59, 59, DateTimeKind.Utc).AddTicks(9_995_000);
        _db.Payments.Add(new Payment
        {
            LeaseId = leaseId,
            Amount = 250m,
            Method = PaymentMethod.Cash,
            PaidOnUtc = finalTick,
            Reference = "REF-FINAL-TICK"
        });
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var queries = new PaymentQueries(_db);
        var toUtc = new DateTime(2026, 6, 30, 23, 59, 59, DateTimeKind.Utc).AddTicks(9_999_999);
        var result = await queries.GetPagedAsync(
            new PagedQuery { Search = "REF-FINAL-TICK" },
            new PaymentFilter(LeaseId: leaseId, ToUtc: toUtc),
            TestContext.Current.CancellationToken);

        result.Total.Should().Be(1);
    }
}
