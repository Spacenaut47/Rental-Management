using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace RentalManagement.Api.Health;

public sealed class LogDatabaseHealthCheck : IHealthCheck
{
    private const double DegradedUsagePercent = 80;
    private readonly string _databasePath;
    private readonly long _maxSizeBytes;

    public LogDatabaseHealthCheck(IConfiguration configuration)
    {
        // Locate the SQLite sink by name rather than by position so adding or
        // reordering sinks does not break the check. Fall back to the second
        // sink for configurations that omit the sink name.
        var sink = configuration.GetSection("Serilog:WriteTo").GetChildren()
            .FirstOrDefault(s => string.Equals(s["Name"], "SQLite", StringComparison.OrdinalIgnoreCase))
            ?? configuration.GetSection("Serilog:WriteTo:1");

        var configuredPath = sink["Args:sqliteDbPath"];
        if (string.IsNullOrWhiteSpace(configuredPath))
        {
            throw new InvalidOperationException("The Serilog SQLite database path is not configured.");
        }

        var maxDatabaseSizeMb = sink.GetValue<int?>("Args:maxDatabaseSize");
        if (maxDatabaseSizeMb is null or <= 0)
        {
            throw new InvalidOperationException("The Serilog SQLite maximum database size must be greater than zero.");
        }

        // Serilog's SQLite sink resolves relative paths against the working
        // directory, so the health check must do the same.
        _databasePath = Path.GetFullPath(configuredPath);
        _maxSizeBytes = checked((long)maxDatabaseSizeMb.Value * 1024 * 1024);
    }

    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        if (!File.Exists(_databasePath))
        {
            return HealthCheckResult.Unhealthy("The log database file is missing.");
        }

        try
        {
            var sizeBytes = GetDatabaseSizeBytes();
            var usagePercent = sizeBytes * 100d / _maxSizeBytes;
            var data = new Dictionary<string, object>
            {
                ["databaseSizeBytes"] = sizeBytes,
                ["databaseSizeLimitBytes"] = _maxSizeBytes,
                ["usagePercent"] = Math.Round(usagePercent, 2)
            };

            await using var connection = new SqliteConnection(new SqliteConnectionStringBuilder
            {
                DataSource = _databasePath,
                Mode = SqliteOpenMode.ReadOnly,
                Pooling = false
            }.ToString());
            await connection.OpenAsync(cancellationToken);

            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'Logs' LIMIT 1";
            if (await command.ExecuteScalarAsync(cancellationToken) is null)
            {
                return HealthCheckResult.Unhealthy("The log database does not contain the Logs table.", data: data);
            }

            if (usagePercent >= 100)
            {
                return HealthCheckResult.Unhealthy("The log database has reached its configured size cap.", data: data);
            }

            if (usagePercent >= DegradedUsagePercent)
            {
                return HealthCheckResult.Degraded("The log database is nearing its configured size cap.", data: data);
            }

            return HealthCheckResult.Healthy("The log database is readable and below its size warning threshold.", data);
        }
        catch (SqliteException exception)
        {
            return HealthCheckResult.Unhealthy(
                "The log database could not be read.",
                exception,
                new Dictionary<string, object> { ["sqliteErrorCode"] = exception.SqliteErrorCode });
        }
        catch (IOException exception)
        {
            return HealthCheckResult.Unhealthy("The log database file could not be accessed.", exception);
        }
        catch (UnauthorizedAccessException exception)
        {
            return HealthCheckResult.Unhealthy("The log database file could not be accessed.", exception);
        }
    }

    private long GetDatabaseSizeBytes()
    {
        var size = new FileInfo(_databasePath).Length;
        var walPath = $"{_databasePath}-wal";
        if (File.Exists(walPath))
        {
            size += new FileInfo(walPath).Length;
        }

        return size;
    }
}
