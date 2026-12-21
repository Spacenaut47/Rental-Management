using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Domain.Entities;
using Xunit;

namespace RentalManagement.Tests.Integration;

public sealed class AppDbContextDateTimeTests
{
    [Fact]
    public async Task ReadingTimestamps_ReturnsUtcKindForNonNullableAndNullableColumns()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        var timestamp = new DateTime(2026, 12, 19, 0, 0, 0, DateTimeKind.Utc);

        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        database.Db.Properties.AddRange(
            new Property
            {
                Id = 1,
                Name = "With update",
                AddressLine1 = "1 Main St",
                City = "Test City",
                State = "TS",
                Zip = "00000",
                Country = "US",
                CreatedAt = timestamp,
                UpdatedAt = timestamp.AddHours(1)
            },
            new Property
            {
                Id = 2,
                Name = "Without update",
                AddressLine1 = "2 Main St",
                City = "Test City",
                State = "TS",
                Zip = "00000",
                Country = "US",
                CreatedAt = timestamp,
                UpdatedAt = null
            });
        await database.Db.SaveChangesAsync(cancellationToken);
        database.Db.ChangeTracker.Clear();

        var properties = await database.Db.Properties
            .AsNoTracking()
            .OrderBy(property => property.Id)
            .ToListAsync(cancellationToken);

        var updated = properties[0];
        updated.CreatedAt.Kind.Should().Be(DateTimeKind.Utc);
        updated.CreatedAt.Should().Be(timestamp);
        updated.UpdatedAt.Should().Be(timestamp.AddHours(1));
        updated.UpdatedAt.Value.Kind.Should().Be(DateTimeKind.Utc);
        properties[1].CreatedAt.Kind.Should().Be(DateTimeKind.Utc);
        properties[1].UpdatedAt.Should().BeNull();

        JsonSerializer.Serialize(updated.CreatedAt).Should().Be("\"2026-12-19T00:00:00Z\"");
    }
}
