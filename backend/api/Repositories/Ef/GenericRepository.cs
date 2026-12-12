using backend.Repositories.Interfaces;
using Microsoft.EntityFrameworkCore;
using System.Linq.Expressions;

namespace backend.Repositories.Ef;

public class GenericRepository<T> : IGenericRepository<T> where T : class
{
    protected readonly DbContext _context;
    protected readonly DbSet<T> _set;

    public GenericRepository(DbContext context)
    {
        _context = context ?? throw new ArgumentNullException(nameof(context));
        _set = _context.Set<T>();
    }

    public IQueryable<T> Query() => _set;

    public async Task<T?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => await _set.FindAsync(new object?[] { id }, cancellationToken);

    public async Task<IReadOnlyList<T>> GetAllAsync(CancellationToken cancellationToken = default)
        => await _set.AsNoTracking().ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<T>> FindAsync(
        Expression<Func<T, bool>> predicate,
        CancellationToken cancellationToken = default)
        => await _set.AsNoTracking().Where(predicate).ToListAsync(cancellationToken);

    public async Task AddAsync(T entity, CancellationToken cancellationToken = default)
        => await _set.AddAsync(entity, cancellationToken);

    public void Update(T entity)
    {
        ArgumentNullException.ThrowIfNull(entity);

        // DbSet.Update() attaches the graph and marks every property modified,
        // which is only correct for detached entities. When the instance is
        // already tracked by this context (the common service pattern: fetch,
        // mutate, save), change tracking will persist just the modified
        // properties — and will not overwrite columns changed elsewhere with
        // stale in-memory values.
        var isTracked = _context.ChangeTracker.Entries<T>()
            .Any(entry => ReferenceEquals(entry.Entity, entity));

        if (!isTracked)
            _set.Update(entity);
    }

    public void Remove(T entity) => _set.Remove(entity);
}
