using FluentAssertions;
using Microsoft.AspNetCore.Mvc;
using Moq;
using RentalManagement.Api.Controllers;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Currency;
using Xunit;

namespace RentalManagement.Tests.Controllers;

public class CurrencyControllerUnitTests
{
    [Fact]
    public async Task GetRates_ReturnsOk_WithExchangeRates()
    {
        var dto = new ExchangeRatesDto
        {
            Base = "USD",
            AsOfDate = "2026-12-24",
            Source = "ECB (Frankfurter)",
            IsLive = true,
            Rates = new Dictionary<string, decimal> { ["USD"] = 1m, ["EUR"] = 0.935m }
        };
        var service = new Mock<IExchangeRateService>();
        service.Setup(s => s.GetLatestAsync(It.IsAny<CancellationToken>())).ReturnsAsync(dto);

        var result = await new CurrencyController(service.Object).GetRates(CancellationToken.None);

        result.Result.Should().BeOfType<OkObjectResult>()
            .Which.Value.Should().BeSameAs(dto);
        service.Verify(s => s.GetLatestAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}
