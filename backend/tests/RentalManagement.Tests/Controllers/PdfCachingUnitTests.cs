using System.Security.Claims;
using FluentAssertions;
using FluentValidation;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;
using RentalManagement.Api.Controllers;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Documents;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Dtos.TenantPortal;
using Xunit;

namespace RentalManagement.Tests.Controllers;

public sealed class PdfCachingUnitTests
{
    [Fact]
    public async Task DocumentsController_GetPdf_SetsETagAndPrivateMaxAge_ForImmutableAgreement()
    {
        var service = new Mock<ILeaseAgreementService>();
        service.Setup(s => s.GetPdfAsync(5, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AgreementPdfResult([1, 2, 3], "agreement-5.pdf", "ABC123", true));

        var controller = new DocumentsController(
            service.Object,
            Mock.Of<IValidator<LeaseAgreementCreateDto>>(),
            Mock.Of<IValidator<LeaseAgreementUpdateDto>>(),
            Mock.Of<IValidator<LeaseAgreementVoidDto>>(),
            Mock.Of<IValidator<LeaseAgreementRenewDto>>(),
            Mock.Of<IValidator<LeaseAgreementIssueDto>>())
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };

        var result = await controller.GetPdf(5, CancellationToken.None);

        result.Should().BeOfType<FileContentResult>();
        controller.Response.Headers.CacheControl.ToString().Should().Be("private, max-age=3600");
        controller.Response.Headers.ETag.ToString().Should().Be("\"ABC123\"");
    }

    [Fact]
    public async Task DocumentsController_GetPdf_Returns304_WhenIfNoneMatchMatchesETag()
    {
        var service = new Mock<ILeaseAgreementService>();
        service.Setup(s => s.GetPdfAsync(5, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AgreementPdfResult([1, 2, 3], "agreement-5.pdf", "ABC123", false));

        var httpContext = new DefaultHttpContext();
        httpContext.Request.Headers.IfNoneMatch = "\"ABC123\"";

        var controller = new DocumentsController(
            service.Object,
            Mock.Of<IValidator<LeaseAgreementCreateDto>>(),
            Mock.Of<IValidator<LeaseAgreementUpdateDto>>(),
            Mock.Of<IValidator<LeaseAgreementVoidDto>>(),
            Mock.Of<IValidator<LeaseAgreementRenewDto>>(),
            Mock.Of<IValidator<LeaseAgreementIssueDto>>())
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };

        var result = await controller.GetPdf(5, CancellationToken.None);

        result.Should().BeOfType<StatusCodeResult>()
            .Which.StatusCode.Should().Be(StatusCodes.Status304NotModified);
        controller.Response.Headers.CacheControl.ToString().Should().Be("private, no-cache");
    }

    [Fact]
    public async Task TenantPortalController_GetAgreementPdf_Returns304_OnMatchingWeakETag()
    {
        var agreements = new Mock<ILeaseAgreementService>();
        agreements.Setup(s => s.GetForTenantPdfAsync(12, 9, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AgreementPdfResult([4, 5], "agreement-9.pdf", "HASH9", true));

        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(
                [new Claim(ClaimTypes.NameIdentifier, "12")],
                "Test"))
        };
        httpContext.Request.Headers.IfNoneMatch = "W/\"HASH9\"";

        var controller = new TenantPortalController(
            Mock.Of<ITenantPortalService>(),
            agreements.Object,
            Mock.Of<IValidator<TenantMaintenanceCreateDto>>(),
            Mock.Of<IValidator<TenantPortalProfileUpdateDto>>(),
            Mock.Of<IValidator<TenantSignAgreementDto>>())
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };

        var result = await controller.GetAgreementPdf(9, CancellationToken.None);

        result.Should().BeOfType<StatusCodeResult>()
            .Which.StatusCode.Should().Be(StatusCodes.Status304NotModified);
    }

    [Fact]
    public async Task DocumentsController_GetPdf_DoesNotMatchWildcardInsideQuotedEntityTag()
    {
        var service = new Mock<ILeaseAgreementService>();
        service.Setup(s => s.GetPdfAsync(5, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AgreementPdfResult([1, 2, 3], "agreement-5.pdf", "ABC123", true));

        var httpContext = new DefaultHttpContext();
        httpContext.Request.Headers.IfNoneMatch = "\"a,*,b\"";

        var controller = new DocumentsController(
            service.Object,
            Mock.Of<IValidator<LeaseAgreementCreateDto>>(),
            Mock.Of<IValidator<LeaseAgreementUpdateDto>>(),
            Mock.Of<IValidator<LeaseAgreementVoidDto>>(),
            Mock.Of<IValidator<LeaseAgreementRenewDto>>(),
            Mock.Of<IValidator<LeaseAgreementIssueDto>>())
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };

        var result = await controller.GetPdf(5, CancellationToken.None);

        result.Should().BeOfType<FileContentResult>();
    }

    [Fact]
    public async Task DocumentsController_GetPdf_Returns304_OnWildcardIfNoneMatch()
    {
        var service = new Mock<ILeaseAgreementService>();
        service.Setup(s => s.GetPdfAsync(5, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AgreementPdfResult([1, 2, 3], "agreement-5.pdf", "ABC123", true));

        var httpContext = new DefaultHttpContext();
        httpContext.Request.Headers.IfNoneMatch = "*";

        var controller = new DocumentsController(
            service.Object,
            Mock.Of<IValidator<LeaseAgreementCreateDto>>(),
            Mock.Of<IValidator<LeaseAgreementUpdateDto>>(),
            Mock.Of<IValidator<LeaseAgreementVoidDto>>(),
            Mock.Of<IValidator<LeaseAgreementRenewDto>>(),
            Mock.Of<IValidator<LeaseAgreementIssueDto>>())
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };

        var result = await controller.GetPdf(5, CancellationToken.None);

        result.Should().BeOfType<StatusCodeResult>()
            .Which.StatusCode.Should().Be(StatusCodes.Status304NotModified);
    }
}
