using RentalManagement.Application.Dtos.Currency;

namespace RentalManagement.Infrastructure.Services;

public sealed class ExchangeRateCache : IDisposable
{
    public SemaphoreSlim Gate { get; } = new(1, 1);
    public ExchangeRatesDto? Snapshot { get; set; }
    public ExchangeRatesDto? LastLiveSnapshot { get; set; }
    public DateTimeOffset ExpiresAtUtc { get; set; } = DateTimeOffset.MinValue;

    public void Dispose() => Gate.Dispose();
}
