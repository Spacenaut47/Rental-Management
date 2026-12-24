using FluentAssertions;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Services;
using Xunit;

namespace RentalManagement.Tests.Services;

public class SearchServiceUnitTests
{
    [Fact]
    public async Task SearchAsync_FindsAllEntityTypes_WithExactHrefs()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var now = new DateTime(2026, 12, 13, 12, 0, 0, DateTimeKind.Utc);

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

            StartDateUtc = now.AddDays(-1),
            EndDateUtc = now.AddDays(30),
            CreatedAtUtc = now
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 2, Role = LeaseTenantRole.Primary }]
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

        var results = await new SearchService(db)
            .SearchAsync("alpha", TestContext.Current.CancellationToken);

        results.Should().HaveCount(5);
        results.Should().ContainSingle(r => r.EntityType == "Property")
            .Which.Href.Should().Be("/properties/1");
        results.Should().ContainSingle(r => r.EntityType == "Tenant")
            .Which.Href.Should().Be("/tenants/2");
        results.Should().ContainSingle(r => r.EntityType == "Unit")
            .Which.Href.Should().Be("/units?edit=3");
        results.Should().ContainSingle(r => r.EntityType == "Lease")
            .Which.Href.Should().Be("/leases/4");
        results.Should().ContainSingle(r => r.EntityType == "Payment")
            .Which.Href.Should().Be("/payments?edit=5");
        db.ChangeTracker.Entries<Payment>().Should().BeEmpty();
    }

    [Fact]
    public async Task SearchAsync_MatchesEntityCodes_FirstWithHubHref()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var now = new DateTime(2026, 12, 13, 12, 0, 0, DateTimeKind.Utc);

        var property = new Property
        {
            Name = "Cedar Heights",
            AddressLine1 = "10 Cedar Way",
            City = "Oakville",
            State = "ST",
            Zip = "00000",
            Country = "US",
            CreatedAt = now
        };
        var tenant = new Tenant
        {
            FirstName = "Grace",
            LastName = "Hopper",
            Email = "grace@test.com",
            CreatedAt = now
        };
        db.Properties.Add(property);
        db.Tenants.Add(tenant);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var unit = new Unit { PropertyId = property.Id, UnitNumber = "4C" };
        db.Units.Add(unit);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var lease = new Lease
        {
            UnitId = unit.Id,
            StartDateUtc = now.AddDays(-1),
            EndDateUtc = now.AddDays(30),
            CreatedAtUtc = now,
            LeaseTenants = [new LeaseTenant { TenantId = tenant.Id, Role = LeaseTenantRole.Primary }]
        };
        db.Leases.Add(lease);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();

        var service = new SearchService(db);

        var leaseHits = await service.SearchAsync($"LSE-{lease.Id:D3}", TestContext.Current.CancellationToken);
        leaseHits.Should().NotBeEmpty();
        leaseHits[0].EntityType.Should().Be("Lease");
        leaseHits[0].Id.Should().Be(lease.Id);
        leaseHits[0].Href.Should().Be($"/leases/{lease.Id}");

        var propHits = await service.SearchAsync($"prop-{property.Id}", TestContext.Current.CancellationToken);
        propHits.Should().NotBeEmpty();
        propHits[0].EntityType.Should().Be("Property");
        propHits[0].Id.Should().Be(property.Id);
        propHits[0].Href.Should().Be($"/properties/{property.Id}");

        var tenantHits = await service.SearchAsync($"TEN-{tenant.Id:D3}", TestContext.Current.CancellationToken);
        tenantHits[0].EntityType.Should().Be("Tenant");
        tenantHits[0].Href.Should().Be($"/tenants/{tenant.Id}");

        var unitHits = await service.SearchAsync($"UNT-{unit.Id:D3}", TestContext.Current.CancellationToken);
        unitHits[0].EntityType.Should().Be("Unit");
        unitHits[0].Href.Should().Be($"/units?edit={unit.Id}");

        var payment = new Payment { LeaseId = lease.Id, Amount = 100m, PaidOnUtc = now };
        db.Payments.Add(payment);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();

        var payHits = await service.SearchAsync($"PAY-{payment.Id:D3}", TestContext.Current.CancellationToken);
        payHits[0].EntityType.Should().Be("Payment");
        payHits[0].Href.Should().Be($"/payments?edit={payment.Id}");
    }

    [Fact]
    public async Task SearchAsync_LimitsToFivePerEntityAndTwentyTotal()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var now = new DateTime(2026, 12, 13, 12, 0, 0, DateTimeKind.Utc);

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
                NormalizedEmail = $"MATCH{i}@TEST.COM",
                CreatedAt = now.AddDays(i)
            });
            db.Units.Add(new Unit { Id = 30 + i, PropertyId = 1, UnitNumber = $"Match-{i}" });
            db.Leases.Add(new Lease
            {
                Id = 40 + i,
                UnitId = 30 + i,

                StartDateUtc = now.AddDays(-1),
                EndDateUtc = now.AddDays(30),
                CreatedAtUtc = now.AddDays(i)
            ,
                LeaseTenants = [new LeaseTenant { TenantId = 21, Role = LeaseTenantRole.Primary }]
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

        var results = await new SearchService(db)
            .SearchAsync("match", TestContext.Current.CancellationToken);

        results.Should().HaveCount(20);
        results.GroupBy(r => r.EntityType).Should().OnlyContain(group => group.Count() <= 5);
        results.Where(r => r.EntityType == "Property").Select(r => r.Id)
            .Should().Equal(16, 15, 14, 13, 12);
    }

    [Fact]
    public async Task SearchAsync_ReturnsEmpty_ForBlankQuery()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var results = await new SearchService(database.Db)
            .SearchAsync("   ", TestContext.Current.CancellationToken);

        results.Should().BeEmpty();
    }

    [Fact]
    public async Task SearchAsync_TreatsLikeWildcardsAsLiteralText()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var db = database.Db;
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

        var results = await new SearchService(db)
            .SearchAsync("50%", cancellationToken);

        results.Should().ContainSingle()
            .Which.Title.Should().Be("50% Yield");
    }

    [Fact]
    public async Task SearchAsync_ObservesCancellation()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        using var cancellation = new CancellationTokenSource();
        cancellation.Cancel();

        var act = () => new SearchService(database.Db)
            .SearchAsync("alpha", cancellation.Token);

        await act.Should().ThrowAsync<OperationCanceledException>();
    }
}
