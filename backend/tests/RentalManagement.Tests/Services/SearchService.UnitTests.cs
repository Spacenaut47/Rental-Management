using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace RentalManagement.Tests.Services;

public class SearchServiceUnitTests
{
    private readonly Mock<IUnitOfWork> _uow = new();

    [Fact]
    public async Task SearchAsync_FindsAllEntityTypes_WithExactHrefs()
    {
        var db = CreateContext(nameof(SearchAsync_FindsAllEntityTypes_WithExactHrefs));
        var now = DateTime.UtcNow;
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Alpha House",
            AddressLine1 = "1 Alpha St",
            City = "Springfield",
            State = "ST",
            Zip = "00000",
            Country = "US",
            CreatedAt = now
        });
        db.Tenants.Add(new Tenant
        {
            Id = 2,
            FirstName = "Alpha",
            LastName = "Tester",
            Email = "alpha@test.com",
            CreatedAt = now
        });
        db.Units.Add(new Unit { Id = 3, PropertyId = 1, UnitNumber = "Alpha-3" });
        db.Leases.Add(new Lease
        {
            Id = 4,
            UnitId = 3,
            TenantId = 2,
            StartDateUtc = now.AddDays(-1),
            EndDateUtc = now.AddDays(30),
            CreatedAtUtc = now
        });
        db.Payments.Add(new Payment
        {
            Id = 5,
            LeaseId = 4,
            Amount = 100m,
            Reference = "ALPHA-REF",
            PaidOnUtc = now
        });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();

        SetupRepositories(db);
        var results = await new SearchService(_uow.Object)
            .SearchAsync("alpha", TestContext.Current.CancellationToken);

        results.Should().HaveCount(5);
        results.Should().ContainSingle(r => r.EntityType == "Property")
            .Which.Href.Should().Be("/properties?edit=1");
        results.Should().ContainSingle(r => r.EntityType == "Tenant")
            .Which.Href.Should().Be("/tenants?edit=2");
        results.Should().ContainSingle(r => r.EntityType == "Unit")
            .Which.Href.Should().Be("/units?edit=3");
        results.Should().ContainSingle(r => r.EntityType == "Lease")
            .Which.Href.Should().Be("/leases?edit=4");
        results.Should().ContainSingle(r => r.EntityType == "Payment")
            .Which.Href.Should().Be("/payments?edit=5");
        db.ChangeTracker.Entries<Payment>().Should().BeEmpty();
    }

    [Fact]
    public async Task SearchAsync_LimitsToFivePerEntityAndTwentyTotal()
    {
        var db = CreateContext(nameof(SearchAsync_LimitsToFivePerEntityAndTwentyTotal));
        var now = DateTime.UtcNow;
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Base",
            AddressLine1 = "1 Base St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US"
        });
        for (var i = 1; i <= 6; i++)
        {
            db.Properties.Add(new Property
            {
                Id = 10 + i,
                Name = $"Match Property {i}",
                AddressLine1 = "1 Main St",
                City = "City",
                State = "ST",
                Zip = "00000",
                Country = "US",
                CreatedAt = now.AddDays(i)
            });
            db.Tenants.Add(new Tenant
            {
                Id = 20 + i,
                FirstName = "Match",
                LastName = $"Tenant {i}",
                Email = $"match{i}@test.com",
                CreatedAt = now.AddDays(i)
            });
            db.Units.Add(new Unit { Id = 30 + i, PropertyId = 1, UnitNumber = $"Match-{i}" });
            db.Leases.Add(new Lease
            {
                Id = 40 + i,
                UnitId = 30 + i,
                TenantId = 21,
                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(30),
                CreatedAtUtc = now.AddDays(i)
            });
            db.Payments.Add(new Payment
            {
                Id = 50 + i,
                LeaseId = 41,
                Amount = i,
                Reference = $"match-ref-{i}",
                PaidOnUtc = now.AddDays(i)
            });
        }
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();

        SetupRepositories(db);
        var results = await new SearchService(_uow.Object)
            .SearchAsync("match", TestContext.Current.CancellationToken);

        results.Should().HaveCount(20);
        results.GroupBy(r => r.EntityType).Should().OnlyContain(group => group.Count() <= 5);
        results.Where(r => r.EntityType == "Property").Select(r => r.Id)
            .Should().Equal(16, 15, 14, 13, 12);
    }

    [Fact]
    public async Task SearchAsync_ReturnsEmpty_ForBlankQuery()
    {
        var results = await new SearchService(_uow.Object)
            .SearchAsync("   ", TestContext.Current.CancellationToken);

        results.Should().BeEmpty();
    }

    [Fact]
    public async Task SearchAsync_TreatsLikeWildcardsAsLiteralText()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync(cancellationToken);
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;
        await using var db = new AppDbContext(options);
        await db.Database.EnsureCreatedAsync(cancellationToken);
        db.Properties.AddRange(
            new Property
            {
                Id = 1,
                Name = "50% Yield",
                AddressLine1 = "1 Main St",
                City = "City",
                State = "ST",
                Zip = "00000",
                Country = "US"
            },
            new Property
            {
                Id = 2,
                Name = "50X Yield",
                AddressLine1 = "1 Main St",
                City = "City",
                State = "ST",
                Zip = "00000",
                Country = "US"
            });
        await db.SaveChangesAsync(cancellationToken);

        SetupRepositories(db);
        var results = await new SearchService(_uow.Object)
            .SearchAsync("50%", cancellationToken);

        results.Should().ContainSingle()
            .Which.Title.Should().Be("50% Yield");
    }

    [Fact]
    public async Task SearchAsync_ObservesCancellation()
    {
        var db = CreateContext(nameof(SearchAsync_ObservesCancellation));
        SetupRepositories(db);
        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();

        var act = () => new SearchService(_uow.Object).SearchAsync("alpha", cancellation.Token);

        await act.Should().ThrowAsync<OperationCanceledException>();
    }

    private void SetupRepositories(AppDbContext db)
    {
        _uow.Setup(u => u.Properties).Returns(new GenericRepository<Property>(db));
        _uow.Setup(u => u.Units).Returns(new GenericRepository<Unit>(db));
        _uow.Setup(u => u.GetRepository<Tenant>()).Returns(new GenericRepository<Tenant>(db));
        _uow.Setup(u => u.GetRepository<Lease>()).Returns(new GenericRepository<Lease>(db));
        _uow.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));
    }

    private static AppDbContext CreateContext(string name)
        => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(name).Options);
}
