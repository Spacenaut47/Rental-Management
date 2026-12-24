using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Infrastructure.Persistence;
using Xunit;

namespace RentalManagement.Tests.Integration;

public sealed class SqlitePragmaConnectionInterceptorTests
{
    [Fact]
    public async Task FileBackedConnection_AppliesWalModeAndPerformancePragmas()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        var dbPath = Path.Combine(Path.GetTempPath(), $"rm-wal-test-{Guid.NewGuid():N}.db");

        var interceptor = new SqlitePragmaConnectionInterceptor();

        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseSqlite($"Data Source={dbPath}")
                .AddInterceptors(interceptor)
                .Options;

            await using (var db = new AppDbContext(options))
            {
                await db.Database.EnsureCreatedAsync(cancellationToken);
                await db.Database.OpenConnectionAsync(cancellationToken);
                var connection = (SqliteConnection)db.Database.GetDbConnection();

                (await ReadPragmaStringAsync(connection, "PRAGMA journal_mode;", cancellationToken))
                    .Should().Be("wal");
                (await ReadPragmaIntAsync(connection, "PRAGMA synchronous;", cancellationToken))
                    .Should().Be(1);
                (await ReadPragmaIntAsync(connection, "PRAGMA busy_timeout;", cancellationToken))
                    .Should().Be(5000);
                (await ReadPragmaIntAsync(connection, "PRAGMA cache_size;", cancellationToken))
                    .Should().Be(-8000);
                (await ReadPragmaIntAsync(connection, "PRAGMA temp_store;", cancellationToken))
                    .Should().Be(2);
            }

            // Second connection via the same interceptor omits re-issuing WAL
            // while still applying per-connection cache_size and temp_store.
            var secondOptions = new DbContextOptionsBuilder<AppDbContext>()
                .UseSqlite($"Data Source={dbPath}")
                .AddInterceptors(interceptor)
                .Options;

            await using (var db2 = new AppDbContext(secondOptions))
            {
                await db2.Database.OpenConnectionAsync(cancellationToken);
                var connection2 = (SqliteConnection)db2.Database.GetDbConnection();
                (await ReadPragmaStringAsync(connection2, "PRAGMA journal_mode;", cancellationToken))
                    .Should().Be("wal");
                (await ReadPragmaIntAsync(connection2, "PRAGMA cache_size;", cancellationToken))
                    .Should().Be(-8000);
            }

            await using var probeConn = new SqliteConnection($"Data Source={dbPath}");
            var freshInterceptor = new SqlitePragmaConnectionInterceptor();
            freshInterceptor.BuildPragmaSql(probeConn).Should().Contain("PRAGMA journal_mode = WAL;");
            freshInterceptor.BuildPragmaSql(probeConn).Should().NotContain("PRAGMA journal_mode = WAL;")
                .And.Contain("PRAGMA synchronous = NORMAL;")
                .And.Contain("PRAGMA cache_size = -8000;");
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            foreach (var suffix in new[] { "", "-wal", "-shm" })
            {
                var path = dbPath + suffix;
                if (File.Exists(path))
                    File.Delete(path);
            }
        }
    }

    [Fact]
    public async Task InMemoryConnection_AppliesCommonPragmasWithoutError()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var connection = new SqliteConnection("Data Source=:memory:");
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .AddInterceptors(new SqlitePragmaConnectionInterceptor())
            .Options;

        await using var db = new AppDbContext(options);
        await db.Database.OpenConnectionAsync(cancellationToken);

        (await ReadPragmaIntAsync(connection, "PRAGMA busy_timeout;", cancellationToken))
            .Should().Be(5000);
        (await ReadPragmaIntAsync(connection, "PRAGMA temp_store;", cancellationToken))
            .Should().Be(2);
    }

    private static async Task<string?> ReadPragmaStringAsync(
        SqliteConnection connection,
        string sql,
        CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        var result = await command.ExecuteScalarAsync(cancellationToken);
        return result?.ToString();
    }

    private static async Task<int> ReadPragmaIntAsync(
        SqliteConnection connection,
        string sql,
        CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        var result = await command.ExecuteScalarAsync(cancellationToken);
        return Convert.ToInt32(result);
    }
}
