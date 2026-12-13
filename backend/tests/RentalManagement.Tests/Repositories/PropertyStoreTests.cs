using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Domain.Entities;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Repositories;

/// <summary>
/// Store-level regression tests replacing the old GenericRepository&lt;T&gt; tests.
/// The tracked-update property matters now more than ever: command services
/// load a tracked entity through a store, mutate a few columns, and save —
/// a concurrent change to an untouched column must not be overwritten.
/// </summary>
public class PropertyStoreTests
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
    public async Task TrackedEntityChange_DoesNotOverwriteConcurrentlyChangedColumns()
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

        // Context 1 loads (and tracks) the property through the store.
        await using var ctx1 = new AppDbContext(options);
        var store1 = new PropertyStore(ctx1);
        var entity = await store1.GetByIdAsync(1, cancellationToken);
        entity.Should().NotBeNull();

        // Context 2 concurrently changes a different column and saves.
        await using (var ctx2 = new AppDbContext(options))
        {
            var other = await ctx2.Properties.SingleAsync(cancellationToken);
            other.City = "Concurrent City";
            await ctx2.SaveChangesAsync(cancellationToken);
        }

        // Context 1 changes only Name. EF emits an UPDATE for the changed
        // columns only, so the concurrent City change survives.
        entity!.Name = "Renamed";
        await ctx1.SaveChangesAsync(cancellationToken);

        await using var verify = new AppDbContext(options);
        var persisted = await verify.Properties.AsNoTracking().SingleAsync(cancellationToken);
        persisted.Name.Should().Be("Renamed");
        persisted.City.Should().Be("Concurrent City");
    }

    [Fact]
    public async Task AddAndRemove_RoundTrip()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync(cancellationToken);
        var options = SqliteOptions(connection);

        await using (var seed = new AppDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync(cancellationToken);
        }

        await using (var ctx = new AppDbContext(options))
        {
            var store = new PropertyStore(ctx);
            store.Add(SampleProperty());
            await ctx.SaveChangesAsync(cancellationToken);

            (await store.ExistsAsync(1, cancellationToken)).Should().BeTrue();
            (await store.HasUnitsAsync(1, cancellationToken)).Should().BeFalse();
            (await store.HasMaintenanceRequestsAsync(1, cancellationToken)).Should().BeFalse();

            var loaded = await store.GetByIdAsync(1, cancellationToken);
            loaded.Should().NotBeNull();
            store.Remove(loaded!);
            await ctx.SaveChangesAsync(cancellationToken);
        }

        await using var verify = new AppDbContext(options);
        (await verify.Properties.AsNoTracking().CountAsync(cancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task HasUnits_AndHasMaintenance_DetectReferences()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync(cancellationToken);
        var options = SqliteOptions(connection);

        await using (var seed = new AppDbContext(options))
        {
            await seed.Database.EnsureCreatedAsync(cancellationToken);
            seed.Properties.Add(SampleProperty());
            seed.Units.Add(new Unit { Id = 1, PropertyId = 1, UnitNumber = "1A" });
            seed.MaintenanceRequests.Add(
                new MaintenanceRequest { Id = 1, PropertyId = 1, Title = "Leak" });
            await seed.SaveChangesAsync(cancellationToken);
        }

        await using var ctx = new AppDbContext(options);
        var store = new PropertyStore(ctx);

        (await store.HasUnitsAsync(1, cancellationToken)).Should().BeTrue();
        (await store.HasMaintenanceRequestsAsync(1, cancellationToken)).Should().BeTrue();
        (await store.HasUnitsAsync(999, cancellationToken)).Should().BeFalse();
        (await store.HasMaintenanceRequestsAsync(999, cancellationToken)).Should().BeFalse();
    }
}
