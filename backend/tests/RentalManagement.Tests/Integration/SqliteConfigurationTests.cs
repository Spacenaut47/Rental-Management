using RentalManagement.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace RentalManagement.Tests.Integration;

public sealed class SqliteConfigurationTests(ApiIntegrationFactory factory)
    : IClassFixture<ApiIntegrationFactory>
{
    private CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Connection_UsesWalBusyTimeoutAndForeignKeys()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.OpenConnectionAsync(CancellationToken);
        var connection = db.Database.GetDbConnection();

        await using (var journalCommand = connection.CreateCommand())
        {
            journalCommand.CommandText = "PRAGMA journal_mode";
            var journalMode = await journalCommand.ExecuteScalarAsync(CancellationToken);
            Assert.Equal("wal", journalMode?.ToString());
        }

        var busyTimeout = await ScalarAsync(connection, "PRAGMA busy_timeout");
        Assert.True(busyTimeout >= 5000, $"busy_timeout was {busyTimeout}ms");
        Assert.Equal(1, await ScalarAsync(connection, "PRAGMA foreign_keys"));
    }

    [Fact]
    public async Task QueryIndexes_Exist()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.OpenConnectionAsync(CancellationToken);
        var connection = db.Database.GetDbConnection();

        var names = new List<string>();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT name FROM sqlite_master WHERE type = 'index'";
        await using var reader = await command.ExecuteReaderAsync(CancellationToken);
        while (await reader.ReadAsync(CancellationToken))
            names.Add(reader.GetString(0));

        Assert.Contains("IX_Payments_PaidOnUtc_Amount", names);
        Assert.Contains("IX_Payments_LeaseId_PaidOnUtc", names);
        Assert.Contains("IX_LeaseTenants_TenantId_LeaseId", names);
        Assert.Contains("IX_Leases_UnitId_IsActive_StartDateUtc_EndDateUtc", names);
        Assert.Contains("IX_MaintenanceRequests_TenantId_CreatedAtUtc", names);
        Assert.Contains("IX_MaintenanceRequests_PropertyId_CreatedAtUtc", names);
        Assert.Contains("IX_AuditLogs_AtUtc", names);
        Assert.Contains("IX_AuditLogs_EntityName_AtUtc", names);
    }

    private static async Task<long> ScalarAsync(
        System.Data.Common.DbConnection connection,
        string pragma)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = pragma;
        var value = await command.ExecuteScalarAsync(TestContext.Current.CancellationToken);

        return value switch
        {
            long l => l,
            int i => i,
            string s when long.TryParse(s, out var parsed) => parsed,
            _ => throw new InvalidOperationException($"Unexpected '{pragma}' value: {value}"),
        };
    }
}
