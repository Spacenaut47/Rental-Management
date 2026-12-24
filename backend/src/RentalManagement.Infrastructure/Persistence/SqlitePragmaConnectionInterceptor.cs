using System.Collections.Concurrent;
using System.Data.Common;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace RentalManagement.Infrastructure.Persistence;

/// <summary>
/// Applies per-connection SQLite pragmas for concurrency and performance:
/// <c>busy_timeout = 5000</c>, <c>temp_store = MEMORY</c>, and
/// <c>cache_size = -8000</c> on all SQLite connections, plus
/// <c>synchronous = NORMAL</c> per connection and <c>journal_mode = WAL</c> once
/// per file-backed database (skipping <c>:memory:</c> connections where WAL is a no-op).
/// </summary>
public sealed class SqlitePragmaConnectionInterceptor : DbConnectionInterceptor
{
    private const string CommonPragmasSql =
        "PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -8000;";

    private const string FileBackedPerConnectionPragmasSql =
        "PRAGMA synchronous = NORMAL;";

    private const string FileBackedWalPragmaSql =
        "PRAGMA journal_mode = WAL;";

    private readonly ConcurrentDictionary<string, byte> _walInitializedDatabases =
        new(StringComparer.OrdinalIgnoreCase);

    public override void ConnectionOpened(
        DbConnection connection,
        ConnectionEndEventData eventData)
    {
        Apply(connection);
        base.ConnectionOpened(connection, eventData);
    }

    public override async Task ConnectionOpenedAsync(
        DbConnection connection,
        ConnectionEndEventData eventData,
        CancellationToken cancellationToken = default)
    {
        await ApplyAsync(connection, cancellationToken);
        await base.ConnectionOpenedAsync(connection, eventData, cancellationToken);
    }

    private void Apply(DbConnection connection)
    {
        if (connection is not SqliteConnection sqlite)
            return;

        using var command = connection.CreateCommand();
        command.CommandText = BuildPragmaSql(sqlite);
        command.ExecuteNonQuery();
    }

    private async Task ApplyAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        if (connection is not SqliteConnection sqlite)
            return;

        await using var command = connection.CreateCommand();
        command.CommandText = BuildPragmaSql(sqlite);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    internal string BuildPragmaSql(SqliteConnection sqlite)
    {
        var isInMemory =
            string.IsNullOrWhiteSpace(sqlite.DataSource) ||
            string.Equals(sqlite.DataSource, ":memory:", StringComparison.OrdinalIgnoreCase) ||
            new SqliteConnectionStringBuilder(sqlite.ConnectionString).Mode == SqliteOpenMode.Memory;

        if (isInMemory)
            return CommonPragmasSql;

        var fullPath = Path.GetFullPath(sqlite.DataSource);
        var needsWal = _walInitializedDatabases.TryAdd(fullPath, 0);

        return needsWal
            ? $"{FileBackedWalPragmaSql} {FileBackedPerConnectionPragmasSql} {CommonPragmasSql}"
            : $"{FileBackedPerConnectionPragmasSql} {CommonPragmasSql}";
    }
}
