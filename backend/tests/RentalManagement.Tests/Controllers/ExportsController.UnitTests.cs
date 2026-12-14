using System.Reflection;
using System.Security.Claims;
using RentalManagement.Api.Controllers;
using RentalManagement.Application.Dtos.Exports;
using RentalManagement.Api.Security;
using RentalManagement.Application.Contracts;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using Xunit;

namespace RentalManagement.Tests.Controllers;

public class ExportsControllerUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    private readonly Mock<IExportService> _service = new();

    [Fact]
    public async Task Export_StreamsResponse_WithDatedCsvFilename()
    {
        ExportQuery? observedQuery = null;
        Stream? observedBody = null;
        _service
            .Setup(s => s.ExportAsync(
                "properties",
                It.IsAny<ExportQuery>(),
                It.IsAny<Stream>(),
                It.IsAny<CancellationToken>()))
            .Callback<string, ExportQuery, Stream, CancellationToken>((_, query, body, _) =>
            {
                observedQuery = query;
                observedBody = body;
            })
            .ReturnsAsync("properties-20261213.csv");

        using var body = new MemoryStream();
        var controller = CreateController(body);
        var query = new ExportQuery { Page = 99, PageSize = 1 };

        var result = await controller.Export("properties", query, CancellationToken.None);

        result.Should().BeOfType<EmptyResult>();
        observedQuery.Should().BeSameAs(query);
        observedBody.Should().BeSameAs(body);
        controller.Response.ContentType.Should().Be("text/csv");
        controller.Response.Headers.ContentDisposition.ToString()
            .Should().Be("attachment; filename=\"properties-20261213.csv\"");
        _service.Verify(s => s.ExportAsync(
            "properties", query, body, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Export_InvalidEntity_ReturnsBadRequest_WithoutInvokingService()
    {
        var result = await CreateController()
            .Export("unknown", new ExportQuery(), CancellationToken.None);

        result.Should().BeOfType<BadRequestObjectResult>();
        _service.Verify(s => s.ExportAsync(
            It.IsAny<string>(),
            It.IsAny<ExportQuery>(),
            It.IsAny<Stream>(),
            It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData("audit")]
    [InlineData(" audit")]
    [InlineData("audit ")]
    [InlineData(" AUDIT ")]
    public async Task Export_AuditViaStaffRoute_IsForbidden_WithoutInvokingService(string entity)
    {
        var result = await CreateController()
            .Export(entity, new ExportQuery(), CancellationToken.None);

        result.Should().BeOfType<ForbidResult>();
        _service.Verify(s => s.ExportAsync(
            It.IsAny<string>(),
            It.IsAny<ExportQuery>(),
            It.IsAny<Stream>(),
            It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ExportAudit_UsesAuditEntityKey()
    {
        using var body = new MemoryStream();
        _service
            .Setup(s => s.ExportAsync(
                "audit",
                It.IsAny<ExportQuery>(),
                It.IsAny<Stream>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync("audit-20261213.csv");

        var result = await CreateController(body)
            .ExportAudit(new ExportQuery(), CancellationToken.None);

        result.Should().BeOfType<EmptyResult>();
        _service.Verify(s => s.ExportAsync(
            "audit",
            It.IsAny<ExportQuery>(),
            It.IsAny<Stream>(),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task NonAdmin_CannotExportAudit()
    {
        var auditAction = typeof(ExportsController).GetMethod(nameof(ExportsController.ExportAudit))!;
        auditAction.GetCustomAttributes<AuthorizeAttribute>(inherit: true)
            .Select(attribute => attribute.Policy)
            .Should().Contain(Policies.AdminOnly);

        var options = new AuthorizationOptions();
        Policies.AddRolePolicies(options);
        var policyProvider = new DefaultAuthorizationPolicyProvider(Options.Create(options));
        var handlers = new DefaultAuthorizationHandlerProvider([new RoleRequirementHandler()]);
        var authorization = new DefaultAuthorizationService(
            policyProvider,
            handlers,
            NullLogger<DefaultAuthorizationService>.Instance,
            new DefaultAuthorizationHandlerContextFactory(),
            new DefaultAuthorizationEvaluator(),
            Options.Create(options));

        var staff = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Role, "Staff")], "test"));
        var decision = await authorization.AuthorizeAsync(staff, Policies.AdminOnly);

        decision.Succeeded.Should().BeFalse();
    }

    private ExportsController CreateController(MemoryStream? body = null)
    {
        var httpContext = new DefaultHttpContext();
        if (body is not null)
            httpContext.Response.Body = body;

        return new ExportsController(_service.Object, new FixedTimeProvider(Now))
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };
    }

    private sealed class RoleRequirementHandler : AuthorizationHandler<RolesAuthorizationRequirement>
    {
        protected override Task HandleRequirementAsync(
            AuthorizationHandlerContext context,
            RolesAuthorizationRequirement requirement)
        {
            if (requirement.AllowedRoles?.Any(role => context.User.IsInRole(role)) == true)
                context.Succeed(requirement);

            return Task.CompletedTask;
        }
    }
}
