using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Infrastructure.Persistence;
using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace RentalManagement.Tests.Repositories;

public class GenericRepositoryTests
{
    private static Property SampleProperty() => new()
    {
        Id = 1,
        Name = "Original",
        AddressLine1 = "1 Main St",
        City = "Original City",
        State = "ST",
        Zip = "00000",
        Country = "US"
    };

    private static DbContextOptions<AppDbContext> SqliteOptions(SqliteConnection connection)
        => new DbContextOptionsBuilder<AppDbContext>().UseSqlite(connection).Options;

    [Fact]
    public async Task Update_OnTrackedEntity_DoesNotOverwriteConcurrentlyChangedColumns()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync(cancellationToken);
        var options = SqliteOptions(connection);

        await using (var seed = new AppDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync(cancellationToken);
            seed.Properties.Add(SampleProperty());
            await seed.SaveChangesAsync(cancellationToken);
        }

        // Context 1 loads (and tracks) the property.
        await using var ctx1 = new AppDbContext(options);
        var repo1 = new GenericRepository<Property>(ctx1);
        var entity = await repo1.GetByIdAsync(1, cancellationToken);
        entity.Should().NotBeNull();

        // Context 2 concurrently changes a different column and saves.
        await using (var ctx2 = new AppDbContext(options))
        {
            var other = await ctx2.Properties.SingleAsync(cancellationToken);
            other.City = "Concurrent City";
            await ctx2.SaveChangesAsync(cancellationToken);
        }

        // Context 1 changes only Name. With the old DbSet.Update() behavior,
        // the tracked entity would be marked fully modified and its stale
        // City would overwrite the concurrent change.
        entity!.Name = "Renamed";
        repo1.Update(entity);
        await ctx1.SaveChangesAsync(cancellationToken);

        await using var verify = new AppDbContext(options);
        var persisted = await verify.Properties.AsNoTracking().SingleAsync(cancellationToken);
        persisted.Name.Should().Be("Renamed");
        persisted.City.Should().Be("Concurrent City");
    }

    [Fact]
    public async Task Update_OnDetachedEntity_AttachesAndPersistsValues()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync(cancellationToken);
        var options = SqliteOptions(connection);

        await using (var seed = new AppDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync(cancellationToken);
            seed.Properties.Add(SampleProperty());
            await seed.SaveChangesAsync(cancellationToken);
        }

        await using var ctx = new AppDbContext(options);
        var repo = new GenericRepository<Property>(ctx);
        var detached = SampleProperty();
        detached.Name = "Detached Name";
        detached.City = "Detached City";

        repo.Update(detached);
        await ctx.SaveChangesAsync(cancellationToken);

        await using var verify = new AppDbContext(options);
        var persisted = await verify.Properties.AsNoTracking().SingleAsync(cancellationToken);
        persisted.Name.Should().Be("Detached Name");
        persisted.City.Should().Be("Detached City");
    }
}
