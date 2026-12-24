using System.Net;
using System.Text;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using RentalManagement.Infrastructure.Services;
using Xunit;

namespace RentalManagement.Tests.Services;

public class FrankfurterExchangeRateServiceUnitTests
{
    private sealed class FakeTimeProvider(DateTimeOffset initial) : TimeProvider
    {
        private DateTimeOffset _now = initial;
        public override DateTimeOffset GetUtcNow() => _now;
        public void Advance(TimeSpan delta) => _now = _now.Add(delta);
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> handler) : HttpMessageHandler
    {
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(handler(request));
        }
    }

    [Fact]
    public async Task GetLatestAsync_ParsesLiveRates_CachesWithinTtl_AndRefreshesAfterExpiry()
    {
        var time = new FakeTimeProvider(new DateTimeOffset(2026, 12, 24, 12, 0, 0, TimeSpan.Zero));
        var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(
                """{"amount":1.0,"base":"USD","date":"2026-12-24","rates":{"EUR":0.93502,"INR":92.89}}""",
                Encoding.UTF8,
                "application/json")
        });
        using var http = new HttpClient(handler);
        using var cache = new ExchangeRateCache();
        var service = new FrankfurterExchangeRateService(
            http,
            cache,
            new ExchangeRateOptions { CacheMinutes = 60 },
            time,
            NullLogger<FrankfurterExchangeRateService>.Instance);

        var first = await service.GetLatestAsync(TestContext.Current.CancellationToken);
        first.IsLive.Should().BeTrue();
        first.IsStale.Should().BeFalse();
        first.AsOfDate.Should().Be("2026-12-24");
        first.Rates["USD"].Should().Be(1m);
        first.Rates["EUR"].Should().Be(0.93502m);
        first.Rates["INR"].Should().Be(92.89m);
        handler.Calls.Should().Be(1);

        time.Advance(TimeSpan.FromMinutes(30));
        var cached = await service.GetLatestAsync(TestContext.Current.CancellationToken);
        cached.Should().BeSameAs(first);
        handler.Calls.Should().Be(1);

        time.Advance(TimeSpan.FromMinutes(31));
        var refreshed = await service.GetLatestAsync(TestContext.Current.CancellationToken);
        refreshed.IsLive.Should().BeTrue();
        handler.Calls.Should().Be(2);
    }

    [Fact]
    public async Task GetLatestAsync_ReturnsStaleSnapshot_WhenRefreshFailsAfterSuccess()
    {
        var time = new FakeTimeProvider(new DateTimeOffset(2026, 12, 24, 12, 0, 0, TimeSpan.Zero));
        var shouldFail = false;
        var handler = new StubHandler(_ =>
        {
            if (shouldFail) throw new HttpRequestException("Upstream unreachable");
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(
                    """{"date":"2026-12-24","rates":{"EUR":0.93}}""",
                    Encoding.UTF8,
                    "application/json")
            };
        });
        using var http = new HttpClient(handler);
        using var cache = new ExchangeRateCache();
        var service = new FrankfurterExchangeRateService(
            http,
            cache,
            new ExchangeRateOptions { CacheMinutes = 10, ErrorRetrySeconds = 60 },
            time,
            NullLogger<FrankfurterExchangeRateService>.Instance);

        var live = await service.GetLatestAsync(TestContext.Current.CancellationToken);
        live.IsLive.Should().BeTrue();

        shouldFail = true;
        time.Advance(TimeSpan.FromMinutes(11));
        var stale = await service.GetLatestAsync(TestContext.Current.CancellationToken);
        stale.IsLive.Should().BeTrue();
        stale.IsStale.Should().BeTrue();
        stale.Rates["EUR"].Should().Be(0.93m);
    }

    [Fact]
    public async Task GetLatestAsync_ReturnsUnavailableWithUsdOnly_WhenColdStartFails()
    {
        var time = new FakeTimeProvider(new DateTimeOffset(2026, 12, 24, 12, 0, 0, TimeSpan.Zero));
        var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        using var http = new HttpClient(handler);
        using var cache = new ExchangeRateCache();
        var service = new FrankfurterExchangeRateService(
            http,
            cache,
            new ExchangeRateOptions { ErrorRetrySeconds = 120 },
            time,
            NullLogger<FrankfurterExchangeRateService>.Instance);

        var result = await service.GetLatestAsync(TestContext.Current.CancellationToken);
        result.IsLive.Should().BeFalse();
        result.IsStale.Should().BeFalse();
        result.Source.Should().Be("unavailable");
        result.Rates.Should().ContainKey("USD").And.HaveCount(1);
    }
}
