using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Currency;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class CurrencyController : ControllerBase
{
    private readonly IExchangeRateService _exchangeRates;

    public CurrencyController(IExchangeRateService exchangeRates)
        => _exchangeRates = exchangeRates ?? throw new ArgumentNullException(nameof(exchangeRates));

    [HttpGet("rates")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ExchangeRatesDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ExchangeRatesDto>> GetRates(CancellationToken cancellationToken = default)
    {
        var result = await _exchangeRates.GetLatestAsync(cancellationToken);
        Response.Headers.CacheControl = result.IsLive && !result.IsStale ? "public, max-age=300" : "no-store";
        return Ok(result);
    }
}
