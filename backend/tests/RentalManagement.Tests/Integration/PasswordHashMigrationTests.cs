using RentalManagement.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Xunit;

namespace RentalManagement.Tests.Integration;

public sealed class PasswordHashMigrationTests
{
    [Fact]
    public async Task MigrationPreservesLegacyPasswordHashAndSalt()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        var databasePath = Path.Combine(
            Path.GetTempPath(),
            $"rental-password-migration-{Guid.NewGuid():N}.db");
        var username = $"legacy-{Guid.NewGuid():N}";
        var hash = Enumerable.Range(1, 32).Select(value => (byte)value).ToArray();
        var salt = Enumerable.Range(1, 16).Select(value => (byte)value).ToArray();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite($"Data Source={databasePath};Pooling=False")
            .Options;

        try
        {
            await using var db = new AppDbContext(options);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync("20261125165230_EnforceDataIntegrity", cancellationToken);

            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO Users
                    (Username, Email, NormalizedUsername, NormalizedEmail, PasswordHash, PasswordSalt, Role, CreatedAt)
                VALUES
                    ({username}, {username + "@test.local"}, {username.ToUpperInvariant()},
                     {(username + "@test.local").ToUpperInvariant()}, {hash}, {salt}, {4}, {DateTime.UtcNow});
                """, cancellationToken);

            await migrator.MigrateAsync(null, cancellationToken);
            var migratedUser = await db.Users.SingleAsync(
                user => user.Username == username,
                cancellationToken);

            Assert.Equal(string.Empty, migratedUser.PasswordHash);
            Assert.Equal(hash, migratedUser.LegacyPasswordHash);
            Assert.Equal(salt, migratedUser.LegacyPasswordSalt);
        }
        finally
        {
            foreach (var path in new[] { databasePath, $"{databasePath}-shm", $"{databasePath}-wal" })
            {
                if (File.Exists(path))
                {
                    File.Delete(path);
                }
            }
        }
    }
}
