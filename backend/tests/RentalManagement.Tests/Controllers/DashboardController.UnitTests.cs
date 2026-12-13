using RentalManagement.Api.Controllers;
using RentalManagement.Application.Dtos.Dashboard;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Application.Contracts;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc;
using Moq;
using Xunit;

namespace RentalManagement.Tests.Controllers;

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

    [Fact]
    public async Task GetAnalytics_ReturnsOk_WithAnalytics()
    {
        var analytics = new DashboardAnalyticsDto
        {
            Days = 30,
            Collected = 500.25m,
            PreviousCollected = 400m,
            ChangePercent = 25.1,
            OccupancyRate = 80,
            LeasesExpiringSoon = 2,
            RevenueTrend = [new RevenuePointDto { Date = "2026-11-29", Amount = 10m }],
            MaintenanceByStatus = [new StatusCountDto { Status = "Open", Count = 3 }]
        };
        var service = new Mock<IDashboardService>();
        service.Setup(s => s.GetAnalyticsAsync(30, It.IsAny<CancellationToken>())).ReturnsAsync(analytics);

        var result = await new DashboardController(service.Object)
            .GetAnalytics(30, CancellationToken.None);

        result.Result.Should().BeOfType<OkObjectResult>()
            .Which.Value.Should().BeSameAs(analytics);
        service.Verify(s => s.GetAnalyticsAsync(30, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task GetAnalytics_ThrowsArgumentException_ForUnsupportedDays()
    {
        var service = new Mock<IDashboardService>();
        service.Setup(s => s.GetAnalyticsAsync(14, It.IsAny<CancellationToken>()))
            .ThrowsAsync(new ArgumentException("days must be one of 7, 30, 90, or 180.", "days"));

        Func<Task> act = () => new DashboardController(service.Object)
            .GetAnalytics(14, CancellationToken.None);

        await act.Should().ThrowAsync<ArgumentException>();
    }
}
