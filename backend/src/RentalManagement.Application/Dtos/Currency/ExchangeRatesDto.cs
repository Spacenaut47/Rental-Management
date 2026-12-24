namespace RentalManagement.Application.Dtos.Currency;

public sealed class ExchangeRatesDto
{
    public string Base { get; init; } = "USD";
    public string? AsOfDate { get; init; }
    public DateTime FetchedAtUtc { get; init; }
    public string Source { get; init; } = string.Empty;
    public bool IsLive { get; init; }
    public bool IsStale { get; init; }
    public IReadOnlyDictionary<string, decimal> Rates { get; init; } =
        new Dictionary<string, decimal> { ["USD"] = 1m };
}
