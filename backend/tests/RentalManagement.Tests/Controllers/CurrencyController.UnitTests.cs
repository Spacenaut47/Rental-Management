using FluentAssertions;
using Microsoft.AspNetCore.Http;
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
    public async Task GetRates_ReturnsOk_WithLiveCacheControl()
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

        var controller = new CurrencyController(service.Object)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        var result = await controller.GetRates(CancellationToken.None);

        result.Result.Should().BeOfType<OkObjectResult>()
            .Which.Value.Should().BeSameAs(dto);
        controller.Response.Headers.CacheControl.ToString().Should().Be("public, max-age=300");
        service.Verify(s => s.GetLatestAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task GetRates_SetsNoStore_WhenRatesAreNotLive()
    {
        var dto = new ExchangeRatesDto
        {
            Base = "USD",
            Source = "unavailable",
            IsLive = false,
            Rates = new Dictionary<string, decimal> { ["USD"] = 1m }
        };
        var service = new Mock<IExchangeRateService>();
        service.Setup(s => s.GetLatestAsync(It.IsAny<CancellationToken>())).ReturnsAsync(dto);

        var controller = new CurrencyController(service.Object)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        await controller.GetRates(CancellationToken.None);

        controller.Response.Headers.CacheControl.ToString().Should().Be("no-store");
    }

    [Fact]
    public async Task GetRates_SetsNoStore_WhenRatesAreStale()
    {
        var dto = new ExchangeRatesDto
        {
            Base = "USD",
            AsOfDate = "2026-12-23",
            Source = "ECB (Frankfurter)",
            IsLive = true,
            IsStale = true,
            Rates = new Dictionary<string, decimal> { ["USD"] = 1m, ["EUR"] = 0.935m }
        };
        var service = new Mock<IExchangeRateService>();
        service.Setup(s => s.GetLatestAsync(It.IsAny<CancellationToken>())).ReturnsAsync(dto);

        var controller = new CurrencyController(service.Object)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        await controller.GetRates(CancellationToken.None);

        controller.Response.Headers.CacheControl.ToString().Should().Be("no-store");
    }
}
