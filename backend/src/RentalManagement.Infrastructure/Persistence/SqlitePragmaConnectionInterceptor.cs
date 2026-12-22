using System.Data.Common;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace RentalManagement.Infrastructure.Persistence;

/// <summary>
/// Applies per-connection SQLite pragmas for concurrency and performance:
/// <c>busy_timeout = 5000</c>, <c>temp_store = MEMORY</c>, and
/// <c>cache_size = -20000</c> on all SQLite connections, plus
/// <c>journal_mode = WAL</c> and <c>synchronous = NORMAL</c> on file-backed
/// databases (skipping <c>:memory:</c> connections where WAL is a no-op).
/// </summary>
public sealed class SqlitePragmaConnectionInterceptor : DbConnectionInterceptor
{
    private const string CommonPragmasSql =
        "PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -20000;";

    private const string FileBackedPragmasSql =
        "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;";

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

    private static void Apply(DbConnection connection)
    {
        if (connection is not SqliteConnection sqlite)
            return;

        using var command = connection.CreateCommand();
        command.CommandText = BuildPragmaSql(sqlite);
        command.ExecuteNonQuery();
    }

    private static async Task ApplyAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        if (connection is not SqliteConnection sqlite)
            return;

        await using var command = connection.CreateCommand();
        command.CommandText = BuildPragmaSql(sqlite);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    private static string BuildPragmaSql(SqliteConnection sqlite)
    {
        var isInMemory =
            string.IsNullOrWhiteSpace(sqlite.DataSource) ||
            string.Equals(sqlite.DataSource, ":memory:", StringComparison.OrdinalIgnoreCase) ||
            new SqliteConnectionStringBuilder(sqlite.ConnectionString).Mode == SqliteOpenMode.Memory;

        return isInMemory
            ? CommonPragmasSql
            : $"{FileBackedPragmasSql} {CommonPragmasSql}";
    }
}
