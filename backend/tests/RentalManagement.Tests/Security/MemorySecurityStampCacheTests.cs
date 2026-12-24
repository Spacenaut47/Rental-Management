using FluentAssertions;
using Microsoft.Extensions.Caching.Memory;
using RentalManagement.Infrastructure.Security;
using Xunit;

namespace RentalManagement.Tests.Security;

public sealed class MemorySecurityStampCacheTests
{
    [Fact]
    public void TryGet_ReturnsFalse_WhenEmpty_AndTrueAfterSet()
    {
        using var memoryCache = new MemoryCache(new MemoryCacheOptions());
        var cache = new MemorySecurityStampCache(memoryCache);

        cache.TryGet(42, out var missing).Should().BeFalse();
        missing.Should().BeNull();

        cache.Set(42, "stamp-1", cache.GetVersion(42));
        cache.TryGet(42, out var hit).Should().BeTrue();
        hit.Should().Be("stamp-1");
    }

    [Fact]
    public void Invalidate_RemovesCachedStamp()
    {
        using var memoryCache = new MemoryCache(new MemoryCacheOptions());
        var cache = new MemorySecurityStampCache(memoryCache);

        cache.Set(7, "stamp-a", cache.GetVersion(7));
        cache.Invalidate(7);

        cache.TryGet(7, out var afterInvalidate).Should().BeFalse();
        afterInvalidate.Should().BeNull();
    }

    [Fact]
    public void Set_WithStaleVersionAfterInvalidate_DoesNotRepopulateCache()
    {
        using var memoryCache = new MemoryCache(new MemoryCacheOptions());
        var cache = new MemorySecurityStampCache(memoryCache);

        var versionBeforeReset = cache.GetVersion(11);
        cache.Invalidate(11);
        cache.Set(11, "stale-stamp", versionBeforeReset);

        cache.TryGet(11, out var afterStalePublish).Should().BeFalse();
        afterStalePublish.Should().BeNull();

        var versionAfterReset = cache.GetVersion(11);
        cache.Set(11, "fresh-stamp", versionAfterReset);
        cache.TryGet(11, out var freshHit).Should().BeTrue();
        freshHit.Should().Be("fresh-stamp");
    }

    [Fact]
    public void Set_IgnoresNullOrWhitespaceStamps()
    {
        using var memoryCache = new MemoryCache(new MemoryCacheOptions());
        var cache = new MemorySecurityStampCache(memoryCache);

        var version = cache.GetVersion(9);
        cache.Set(9, null, version);
        cache.Set(9, "   ", version);

        cache.TryGet(9, out _).Should().BeFalse();
    }
}
