using backend.Domain.Entities;
using Microsoft.EntityFrameworkCore.Storage;
using System.Data;

namespace backend.Repositories.Interfaces;

public interface IUnitOfWork : IAsyncDisposable
{
    IGenericRepository<User> Users { get; }
    IGenericRepository<Property> Properties { get; }
    IGenericRepository<Unit> Units { get; }

    IGenericRepository<T> GetRepository<T>() where T : class;

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
    Task<IDbContextTransaction?> BeginTransactionAsync(
        IsolationLevel isolationLevel = IsolationLevel.Serializable,
        CancellationToken cancellationToken = default);
}
