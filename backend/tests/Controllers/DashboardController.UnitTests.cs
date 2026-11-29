using backend.Controllers;
using backend.Dtos.Dashboard;
using backend.Services.Interfaces;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc;
using Moq;
using Xunit;

namespace backend.Tests.Controllers;

public class DashboardControllerUnitTests
{
    [Fact]
    public async Task GetSummary_ReturnsOk_WithSummary()
    {
        var summary = new DashboardSummaryDto
        {
            Properties = 2,
            Tenants = 5,
            Units = 8,
            OccupiedUnits = 4,
            ActiveLeases = 4,
            OpenMaintenance = 1,
            TotalPayments = 999.50m,
            MonthlyRent = 3200m
        };
        var service = new Mock<IDashboardService>();
        service.Setup(s => s.GetSummaryAsync(It.IsAny<CancellationToken>())).ReturnsAsync(summary);

        var controller = new DashboardController(service.Object);

        var result = await controller.GetSummary(CancellationToken.None);

        result.Result.Should().BeOfType<OkObjectResult>()
            .Which.Value.Should().BeSameAs(summary);
    }
}
