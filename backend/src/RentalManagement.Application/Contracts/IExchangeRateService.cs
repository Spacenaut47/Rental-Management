using RentalManagement.Application.Dtos.Currency;

namespace RentalManagement.Application.Contracts;

public interface IExchangeRateService
{
    Task<ExchangeRatesDto> GetLatestAsync(CancellationToken cancellationToken = default);
}
