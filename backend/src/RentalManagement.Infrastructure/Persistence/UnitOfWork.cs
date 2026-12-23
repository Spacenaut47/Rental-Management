using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;

namespace RentalManagement.Infrastructure.Persistence;

public sealed class UnitOfWork : IUnitOfWork
{
    private readonly AppDbContext _db;

    public UnitOfWork(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        => _db.SaveChangesAsync(cancellationToken);

    public async Task<T> ExecuteInTransactionAsync<T>(
        Func<CancellationToken, Task<T>> operation,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(operation);

        // A transaction may already be active (for example when the hosted
        // expiry service is invoked inside another scope); reuse it instead of
        // attempting a nested BEGIN.
        if (_db.Database.CurrentTransaction is not null)
            return await operation(cancellationToken);

        if (_db.Database.GetDbConnection() is not SqliteConnection sqliteConnection)
        {
            await using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);
            var providerResult = await operation(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return providerResult;
        }

        // SQLite deferred transactions that read first and write later fail
        // immediately with SQLITE_BUSY when another writer got in between
        // (the busy timeout does not apply to that lock upgrade). Taking the
        // write lock up front lets competing writers wait for it instead.
        await _db.Database.OpenConnectionAsync(cancellationToken);
        try
        {
            await using var sqliteTransaction = sqliteConnection.BeginTransaction(deferred: false);
            await using var transaction = await _db.Database.UseTransactionAsync(
                sqliteTransaction,
                cancellationToken);
            var result = await operation(cancellationToken);
            await transaction!.CommitAsync(cancellationToken);
            return result;
        }
        finally
        {
            await _db.Database.CloseConnectionAsync();
        }
    }

    public async Task ExecuteInTransactionAsync(
        Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(operation);

        await ExecuteInTransactionAsync<bool>(
            async ct =>
            {
                await operation(ct);
                return true;
            },
            cancellationToken);
    }

    public async Task<T> ExecuteInReadTransactionAsync<T>(
        Func<CancellationToken, Task<T>> operation,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(operation);

        if (_db.Database.CurrentTransaction is not null)
            return await operation(cancellationToken);

        // Deferred transaction: a consistent read snapshot (WAL) that never
        // takes the write lock.
        await using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);
        var result = await operation(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return result;
    }

    public void SetOriginalConcurrencyStamp<TEntity>(TEntity entity, Guid stamp) where TEntity : class
        => _db.Entry(entity).Property("ConcurrencyStamp").OriginalValue = stamp;
}
