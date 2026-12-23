namespace RentalManagement.Application.Persistence;

/// <summary>
/// Persistence unit of work. Transactions are expressed as an explicit
/// infrastructure-independent callback so application code never depends on
/// provider transaction types.
/// </summary>
public interface IUnitOfWork
{
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);

    Task<T> ExecuteInTransactionAsync<T>(
        Func<CancellationToken, Task<T>> operation,
        CancellationToken cancellationToken = default);

    Task ExecuteInTransactionAsync(
        Func<CancellationToken, Task> operation,
        CancellationToken cancellationToken = default);

    /// <summary>
    /// Runs read-only work against a single consistent snapshot without
    /// reserving the write lock, so long reads (for example streaming
    /// exports) never block concurrent writers.
    /// </summary>
    Task<T> ExecuteInReadTransactionAsync<T>(
        Func<CancellationToken, Task<T>> operation,
        CancellationToken cancellationToken = default);

    void SetOriginalConcurrencyStamp<TEntity>(TEntity entity, Guid stamp) where TEntity : class;
}
