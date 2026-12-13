using System.Data.Common;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace RentalManagement.Infrastructure.Persistence;

/// <summary>
/// Applies per-connection SQLite pragmas that EF Core does not set by
/// default. Only the busy timeout is configured here: EF Core's SQLite
/// provider already switches the database to WAL mode (which lets readers —
/// including long-running CSV export snapshots — run concurrently with
/// writers), while its busy timeout defaults to 0, so a contended writer
/// would fail immediately with SQLITE_BUSY instead of waiting briefly.
/// </summary>
public sealed class SqlitePragmaConnectionInterceptor : DbConnectionInterceptor
{
    private const string BusyTimeoutSql = "PRAGMA busy_timeout = 5000;";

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
        if (connection is not SqliteConnection)
            return;

        using var command = connection.CreateCommand();
        command.CommandText = BusyTimeoutSql;
        command.ExecuteNonQuery();
    }

    private static async Task ApplyAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        if (connection is not SqliteConnection)
            return;

        await using var command = connection.CreateCommand();
        command.CommandText = BusyTimeoutSql;
        await command.ExecuteNonQueryAsync(cancellationToken);
    }
}
