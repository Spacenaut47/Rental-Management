using RentalManagement.Api.Health;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace RentalManagement.Tests.Health;

public sealed class LogDatabaseHealthCheckTests
{
    private CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task ReportsHealthyForReadableDatabaseBelowWarningThreshold()
    {
        var path = GetTemporaryDatabasePath();
        try
        {
            await CreateDatabase(path, "CREATE TABLE Logs (Data TEXT);", CancellationToken);

            var result = await CreateHealthCheck(path, 2).CheckHealthAsync(
                new HealthCheckContext(),
                CancellationToken);

            Assert.Equal(HealthStatus.Healthy, result.Status);
            Assert.Contains("databaseSizeBytes", result.Data.Keys);
            Assert.Contains("databaseSizeLimitBytes", result.Data.Keys);
        }
        finally
        {
            DeleteDatabase(path);
        }
    }

    [Fact]
    public async Task ReportsDegradedWhenDatabaseUsesAtLeastEightyPercentOfCap()
    {
        var path = GetTemporaryDatabasePath();
        try
        {
            await CreateDatabase(path, """
                CREATE TABLE Logs (Data BLOB);
                INSERT INTO Logs (Data) VALUES (zeroblob(900000));
                """, CancellationToken);

            var result = await CreateHealthCheck(path, 1).CheckHealthAsync(
                new HealthCheckContext(),
                CancellationToken);

            Assert.Equal(HealthStatus.Degraded, result.Status);
            Assert.True((double)result.Data["usagePercent"] >= 80);
        }
        finally
        {
            DeleteDatabase(path);
        }
    }

    [Fact]
    public async Task ReportsUnhealthyWhenDatabaseIsMissing()
    {
        var path = GetTemporaryDatabasePath();
        try
        {
            var result = await CreateHealthCheck(path, 1).CheckHealthAsync(
                new HealthCheckContext(),
                CancellationToken);

            Assert.Equal(HealthStatus.Unhealthy, result.Status);
            Assert.Contains("missing", result.Description);
        }
        finally
        {
            DeleteDatabase(path);
        }
    }

    [Fact]
    public async Task LocatesSqliteSinkByNameRegardlessOfOrder()
    {
        var path = GetTemporaryDatabasePath();
        try
        {
            await CreateDatabase(path, "CREATE TABLE Logs (Data TEXT);", CancellationToken);
            var configuration = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Serilog:WriteTo:0:Name"] = "SQLite",
                    ["Serilog:WriteTo:0:Args:sqliteDbPath"] = path,
                    ["Serilog:WriteTo:0:Args:maxDatabaseSize"] = "2",
                    ["Serilog:WriteTo:1:Name"] = "Console"
                })
                .Build();

            var result = await new LogDatabaseHealthCheck(configuration).CheckHealthAsync(
                new HealthCheckContext(),
                CancellationToken);

            Assert.Equal(HealthStatus.Healthy, result.Status);
        }
        finally
        {
            DeleteDatabase(path);
        }
    }

    private static LogDatabaseHealthCheck CreateHealthCheck(string path, int maxSizeMb)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Serilog:WriteTo:1:Args:sqliteDbPath"] = path,
                ["Serilog:WriteTo:1:Args:maxDatabaseSize"] = maxSizeMb.ToString()
            })
            .Build();

        return new LogDatabaseHealthCheck(configuration);
    }

    private static async Task CreateDatabase(string path, string sql, CancellationToken cancellationToken)
    {
        await using var connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = path,
            Pooling = false
        }.ToString());
        await connection.OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = sql;
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    private static string GetTemporaryDatabasePath()
        => Path.Combine(Path.GetTempPath(), $"log-health-{Guid.NewGuid():N}.db");

    private static void DeleteDatabase(string path)
    {
        foreach (var candidate in new[] { path, $"{path}-shm", $"{path}-wal" })
        {
            if (File.Exists(candidate))
            {
                File.Delete(candidate);
            }
        }
    }
}
