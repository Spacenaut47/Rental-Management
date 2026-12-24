using FluentAssertions;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Tests.Services;
using Xunit;

namespace RentalManagement.Tests.Queries;

public sealed class LeaseQueriesPropertyFilterTests
{
    [Fact]
    public async Task GetPagedAsync_FiltersByPropertyId()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        var now = DateTime.UtcNow;

        db.Properties.AddRange(
            new Property { Id = 1, Name = "P1", AddressLine1 = "1 St", City = "C", State = "S", Zip = "1", Country = "US" },
            new Property { Id = 2, Name = "P2", AddressLine1 = "2 St", City = "C", State = "S", Zip = "2", Country = "US" });
        db.Units.AddRange(
            new Unit { Id = 10, PropertyId = 1, UnitNumber = "1A", Rent = 1000m },
            new Unit { Id = 20, PropertyId = 2, UnitNumber = "2A", Rent = 1200m });
        db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "Ada",
            LastName = "Lovelace",
            Email = "ada@test.local",
            NormalizedEmail = "ADA@TEST.LOCAL"
        });
        db.Leases.AddRange(
            new Lease
            {
                Id = 100,
                UnitId = 10,
                MonthlyRent = 1000m,
                StartDateUtc = now.AddDays(-5),
                EndDateUtc = now.AddDays(30),
                LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
            },
            new Lease
            {
                Id = 200,
                UnitId = 20,
                MonthlyRent = 1200m,
                StartDateUtc = now.AddDays(-5),
                EndDateUtc = now.AddDays(30),
                LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
            });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var queries = new LeaseQueries(db, TimeProvider.System);
        var result = await queries.GetPagedAsync(
            new PagedQuery { Page = 1, PageSize = 20 },
            unitId: null,
            tenantId: null,
            active: null,
            propertyId: 2,
            cancellationToken: TestContext.Current.CancellationToken);

        result.Total.Should().Be(1);
        result.Items.Should().ContainSingle(l => l.Id == 200 && l.PropertyId == 2);
    }
}
