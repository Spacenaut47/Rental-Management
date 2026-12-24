using Microsoft.Extensions.Caching.Memory;
using RentalManagement.Application.Abstractions;

namespace RentalManagement.Infrastructure.Security;

public sealed class MemorySecurityStampCache : ISecurityStampCache
{
    private static readonly TimeSpan CacheDuration = TimeSpan.FromSeconds(60);
    private readonly IMemoryCache _cache;
    private readonly Lock _sync = new();
    private readonly Dictionary<int, long> _versions = new();

    public MemorySecurityStampCache(IMemoryCache cache)
        => _cache = cache ?? throw new ArgumentNullException(nameof(cache));

    public long GetVersion(int userId)
    {
        lock (_sync)
            return _versions.GetValueOrDefault(userId);
    }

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

    public void Set(int userId, string? stamp, long expectedVersion)
    {
        if (string.IsNullOrWhiteSpace(stamp))
            return;

        lock (_sync)
        {
            if (_versions.GetValueOrDefault(userId) != expectedVersion)
                return;

            _cache.Set(Key(userId), stamp, CacheDuration);
        }
    }

    public void Invalidate(int userId)
    {
        lock (_sync)
        {
            _versions[userId] = _versions.GetValueOrDefault(userId) + 1;
            _cache.Remove(Key(userId));
        }
    }

    private static string Key(int userId) => $"sec-stamp:{userId}";
}
