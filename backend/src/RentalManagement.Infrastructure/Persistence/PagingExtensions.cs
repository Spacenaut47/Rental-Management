using System.Linq.Expressions;
using AutoMapper.QueryableExtensions;
using RentalManagement.Application.Dtos.Common;
using Microsoft.EntityFrameworkCore;

namespace RentalManagement.Infrastructure.Persistence;

public static class PagingExtensions
{
    public static async Task<PagedResult<TDto>> ToPagedResultAsync<TEntity, TDto>(
        this IQueryable<TEntity> query,
        PagedQuery paging,
        AutoMapper.IConfigurationProvider mapperConfiguration,
        IReadOnlyDictionary<string, Expression<Func<TEntity, object>>> sortMap,
        Expression<Func<TEntity, object>> defaultSort,
        Expression<Func<TEntity, object>> tieBreaker,
        bool defaultDescending = true,
        CancellationToken cancellationToken = default,
        int? knownTotal = null)
    {
        paging.Normalize();

        var total = knownTotal ?? await query.CountAsync(cancellationToken);
        var items = await query
            .ApplySort(paging, sortMap, defaultSort, tieBreaker, defaultDescending)
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .ProjectTo<TDto>(mapperConfiguration)
            .ToListAsync(cancellationToken);

        return new PagedResult<TDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    private static IQueryable<TEntity> ApplySort<TEntity>(
        this IQueryable<TEntity> query,
        PagedQuery paging,
        IReadOnlyDictionary<string, Expression<Func<TEntity, object>>> sortMap,
        Expression<Func<TEntity, object>> defaultSort,
        Expression<Func<TEntity, object>> tieBreaker,
        bool defaultDescending)
    {
        var useDefault = paging.SortBy is null;
        Expression<Func<TEntity, object>> key;

        if (useDefault)
        {
            key = defaultSort;
        }
        else if (!sortMap.TryGetValue(paging.SortBy!, out key!))
        {
            throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.");
        }

        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : useDefault && defaultDescending;

        return descending
            ? query.OrderByDescending(key).ThenByDescending(tieBreaker)
            : query.OrderBy(key).ThenBy(tieBreaker);
    }
}
