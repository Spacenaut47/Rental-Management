using backend.Data;
using backend.Domain.Entities;
using backend.Repositories.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using System.Data;

namespace backend.Repositories.Ef;

public class UnitOfWork : IUnitOfWork
{
    private readonly AppDbContext _db;

    private IGenericRepository<User>? _users;
    private IGenericRepository<Property>? _properties;
    private IGenericRepository<Unit>? _units;

    public UnitOfWork(AppDbContext db)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
    }

    public IGenericRepository<User> Users => _users ??= new GenericRepository<User>(_db);
    public IGenericRepository<Property> Properties => _properties ??= new GenericRepository<Property>(_db);
    public IGenericRepository<Unit> Units => _units ??= new GenericRepository<Unit>(_db);

    public IGenericRepository<T> GetRepository<T>() where T : class => new GenericRepository<T>(_db);

    public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        => _db.SaveChangesAsync(cancellationToken);

    public async Task<IDbContextTransaction?> BeginTransactionAsync(
        IsolationLevel isolationLevel = IsolationLevel.Serializable,
        CancellationToken cancellationToken = default)
        => await _db.Database.BeginTransactionAsync(isolationLevel, cancellationToken);

    public ValueTask DisposeAsync() => _db.DisposeAsync();
}
