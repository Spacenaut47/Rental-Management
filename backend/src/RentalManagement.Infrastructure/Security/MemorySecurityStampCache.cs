using Microsoft.Extensions.Caching.Memory;
using RentalManagement.Application.Abstractions;

namespace RentalManagement.Infrastructure.Security;

public sealed class MemorySecurityStampCache : ISecurityStampCache
{
    private static readonly TimeSpan CacheDuration = TimeSpan.FromSeconds(60);
    private readonly IMemoryCache _cache;

    public MemorySecurityStampCache(IMemoryCache cache)
        => _cache = cache ?? throw new ArgumentNullException(nameof(cache));

    public bool TryGet(int userId, out string? stamp)
    {
        if (_cache.TryGetValue(Key(userId), out string? cached) && !string.IsNullOrWhiteSpace(cached))
        {
            stamp = cached;
            return true;
        }

        stamp = null;
        return false;
    }

    public void Set(int userId, string? stamp)
    {
        if (string.IsNullOrWhiteSpace(stamp))
            return;

        _cache.Set(Key(userId), stamp, CacheDuration);
    }

    public void Invalidate(int userId) => _cache.Remove(Key(userId));

    private static string Key(int userId) => $"sec-stamp:{userId}";
}
