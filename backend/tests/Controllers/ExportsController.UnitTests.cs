using System.Reflection;
using System.Security.Claims;
using System.Text;
using backend.Controllers;
using backend.Data;
using backend.Domain.Entities;
using backend.Dtos.Common;
using backend.Dtos.Exports;
using backend.Dtos.Properties;
using backend.Repositories.Ef;
using backend.Security;
using backend.Repositories.Interfaces;
using backend.Services.Implementations;
using backend.Services.Interfaces;
using FluentAssertions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Infrastructure;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using Xunit;

namespace backend.Tests.Controllers;

public class ExportsControllerUnitTests
{
    private readonly Mock<IUnitOfWork> _uow = new();
    private readonly Mock<IPropertyService> _properties = new();
    private readonly Mock<ITenantService> _tenants = new();
    private readonly Mock<IUnitService> _units = new();
    private readonly Mock<ILeaseService> _leases = new();
    private readonly Mock<IPaymentService> _payments = new();
    private readonly Mock<IMaintenanceService> _maintenance = new();
    private readonly Mock<IAuditLogService> _audit = new();

    [Fact]
    public async Task Export_Properties_ReturnsCsvFile_WithDatedFilename()
    {
        var property = new PropertyReadDto
        {
            Id = 1,
            Name = "Oak, \"Prime\"",
            AddressLine1 = "1 Main St",
            City = "Springfield",
            State = "ST",
            Zip = "00000",
            Country = "US",
            CreatedAt = new DateTime(2026, 11, 29, 10, 30, 0, DateTimeKind.Utc)
        };
        var observedPaging = new List<(int Page, int PageSize)>();
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>()))
            .Callback<PagedQuery, CancellationToken>((paging, _) => observedPaging.Add((paging.Page, paging.PageSize)))
            .ReturnsAsync(new PagedResult<PropertyReadDto> { Items = [property], Total = 1 });

        var result = await CreateController()
            .Export("properties", new ExportQuery { Page = 99, PageSize = 1 }, CancellationToken.None);

        var file = result.Should().BeOfType<FileContentResult>().Subject;
        var csv = Encoding.UTF8.GetString(file.FileContents);
        file.ContentType.Should().Be("text/csv");
        file.FileDownloadName.Should().MatchRegex(@"^properties-\d{8}\.csv$");
        csv.Should().StartWith("Id,Name,Description,AddressLine1,AddressLine2,City,State,Zip,Country,CreatedAt,UpdatedAt\r\n");
        csv.Should().Contain("\"Oak, \"\"Prime\"\"\"");
        csv.Should().Contain("2026-11-29T10:30:00.000");
        observedPaging.Should().Equal((1, 200));
    }

    [Fact]
    public async Task Export_Payments_EscapesCommasQuotesAndNewlines()
    {
        var db = CreateContext(nameof(Export_Payments_EscapesCommasQuotesAndNewlines));
        db.Payments.Add(new Payment
        {
            Id = 7,
            LeaseId = 3,
            Amount = 1234.56m,
            PaidOnUtc = new DateTime(2026, 11, 29, 12, 0, 0, DateTimeKind.Utc),
            Reference = "Ref, \"special\"",
            Notes = "first line\nsecond line"
        });
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        db.ChangeTracker.Clear();
        _uow.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));

        var result = await CreateController()
            .Export("payments", new ExportQuery(), CancellationToken.None);

        var file = result.Should().BeOfType<FileContentResult>().Subject;
        var csv = Encoding.UTF8.GetString(file.FileContents);
        csv.Should().StartWith("Id,LeaseId,PaidOnUtc,Amount,Method,Reference,Notes\r\n");
        csv.Should().Contain("\"Ref, \"\"special\"\"\"");
        csv.Should().Contain("\"first line\nsecond line\"");
        csv.Should().Contain(",1234.56,");
        file.FileDownloadName.Should().MatchRegex(@"^payments-\d{8}\.csv$");
        db.ChangeTracker.Entries<Payment>().Should().BeEmpty();
    }

    [Fact]
    public async Task Export_Payments_UsesLeaseIdFilter_WhenProvided()
    {
        var payment = new backend.Dtos.Payments.PaymentReadDto
        {
            Id = 9,
            LeaseId = 4,
            Amount = 75m,
            Reference = "LEASE-4"
        };
        var observedPaging = new List<(int Page, int PageSize)>();
        _payments.Setup(s => s.GetForLeaseAsync(
                It.IsAny<PagedQuery>(),
                4,
                It.IsAny<CancellationToken>()))
            .Callback<PagedQuery, int, CancellationToken>((paging, _, _) => observedPaging.Add((paging.Page, paging.PageSize)))
            .ReturnsAsync(new PagedResult<backend.Dtos.Payments.PaymentReadDto>
            {
                Items = [payment],
                Total = 1
            });

        var result = await CreateController()
            .Export("payments", new ExportQuery { LeaseId = 4 }, CancellationToken.None);

        var file = result.Should().BeOfType<FileContentResult>().Subject;
        Encoding.UTF8.GetString(file.FileContents).Should().Contain("9,4,");
        observedPaging.Should().Equal((1, 200));
    }

    [Fact]
    public async Task Export_InvalidEntity_ReturnsBadRequest()
    {
        var result = await CreateController()
            .Export("unknown", new ExportQuery(), CancellationToken.None);

        result.Should().BeOfType<BadRequestObjectResult>();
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

    private ExportsController CreateController()
        => new(new ExportService(
            _uow.Object,
            _properties.Object,
            _tenants.Object,
            _units.Object,
            _leases.Object,
            _payments.Object,
            _maintenance.Object,
            _audit.Object));

    private static AppDbContext CreateContext(string name)
        => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(name).Options);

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
