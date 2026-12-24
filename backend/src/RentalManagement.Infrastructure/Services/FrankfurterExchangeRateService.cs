using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Currency;

namespace RentalManagement.Infrastructure.Services;

public sealed class FrankfurterExchangeRateService : IExchangeRateService
{
    private readonly HttpClient _httpClient;
    private readonly ExchangeRateCache _cache;
    private readonly ExchangeRateOptions _options;
    private readonly TimeProvider _timeProvider;
    private readonly ILogger<FrankfurterExchangeRateService> _logger;

    public FrankfurterExchangeRateService(
        HttpClient httpClient,
        ExchangeRateCache cache,
        ExchangeRateOptions options,
        TimeProvider timeProvider,
        ILogger<FrankfurterExchangeRateService> logger)
    {
        _httpClient = httpClient ?? throw new ArgumentNullException(nameof(httpClient));
        _cache = cache ?? throw new ArgumentNullException(nameof(cache));
        _options = options ?? throw new ArgumentNullException(nameof(options));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    public async Task<ExchangeRatesDto> GetLatestAsync(CancellationToken cancellationToken = default)
    {
        var now = _timeProvider.GetUtcNow();
        if (_cache.Snapshot is not null && now < _cache.ExpiresAtUtc)
            return _cache.Snapshot;

        await _cache.Gate.WaitAsync(cancellationToken);
        try
        {
            now = _timeProvider.GetUtcNow();
            if (_cache.Snapshot is not null && now < _cache.ExpiresAtUtc)
                return _cache.Snapshot;

            try
            {
                using var response = await _httpClient.GetAsync(_options.Endpoint, cancellationToken);
                response.EnsureSuccessStatusCode();

                var payload = await response.Content.ReadFromJsonAsync<FrankfurterResponse>(
                    cancellationToken: cancellationToken);

                if (payload?.Rates is null || payload.Rates.Count == 0)
                    throw new InvalidOperationException("Exchange rate provider returned an empty rates payload.");

                var rates = new Dictionary<string, decimal>(StringComparer.OrdinalIgnoreCase)
                {
                    ["USD"] = 1m
                };
                foreach (var (code, rate) in payload.Rates)
                {
                    if (!string.IsNullOrWhiteSpace(code) && rate > 0m)
                        rates[code.Trim().ToUpperInvariant()] = rate;
                }

                var fresh = new ExchangeRatesDto
                {
                    Base = "USD",
                    AsOfDate = payload.Date,
                    FetchedAtUtc = now.UtcDateTime,
                    Source = "ECB (Frankfurter)",
                    IsLive = true,
                    IsStale = false,
                    Rates = rates
                };
                _cache.LastLiveSnapshot = fresh;
                _cache.Snapshot = fresh;
                _cache.ExpiresAtUtc = now.AddMinutes(Math.Max(1, _options.CacheMinutes));
                return fresh;
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !cancellationToken.IsCancellationRequested)
            {
                _logger.LogWarning(ex, "Failed to fetch live exchange rates from {Endpoint}.", _options.Endpoint);
                var retryAt = now.AddSeconds(Math.Max(10, _options.ErrorRetrySeconds));
                _cache.ExpiresAtUtc = retryAt;

                if (_cache.LastLiveSnapshot is not null)
                {
                    var stale = new ExchangeRatesDto
                    {
                        Base = _cache.LastLiveSnapshot.Base,
                        AsOfDate = _cache.LastLiveSnapshot.AsOfDate,
                        FetchedAtUtc = _cache.LastLiveSnapshot.FetchedAtUtc,
                        Source = _cache.LastLiveSnapshot.Source,
                        IsLive = true,
                        IsStale = true,
                        Rates = _cache.LastLiveSnapshot.Rates
                    };
                    _cache.Snapshot = stale;
                    return stale;
                }

                var unavailable = new ExchangeRatesDto
                {
                    Base = "USD",
                    AsOfDate = null,
                    FetchedAtUtc = now.UtcDateTime,
                    Source = "unavailable",
                    IsLive = false,
                    IsStale = false,
                    Rates = new Dictionary<string, decimal> { ["USD"] = 1m }
                };
                _cache.Snapshot = unavailable;
                return unavailable;
            }
        }
        finally
        {
            _cache.Gate.Release();
        }
    }

    private sealed class FrankfurterResponse
    {
        [JsonPropertyName("date")]
        public string? Date { get; init; }

        [JsonPropertyName("rates")]
        public Dictionary<string, decimal>? Rates { get; init; }
    }
}
