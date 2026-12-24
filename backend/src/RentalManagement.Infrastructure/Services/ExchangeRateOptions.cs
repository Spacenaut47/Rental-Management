namespace RentalManagement.Infrastructure.Services;

public sealed class ExchangeRateOptions
{
    public string Endpoint { get; set; } =
        "https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,INR,CAD,AUD";
    public int CacheMinutes { get; set; } = 60;
    public int ErrorRetrySeconds { get; set; } = 300;
    public int TimeoutSeconds { get; set; } = 5;
}
