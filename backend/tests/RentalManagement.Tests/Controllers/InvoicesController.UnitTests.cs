using System.Security.Claims;
using FluentAssertions;
using FluentValidation;
using FluentValidation.Results;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;
using RentalManagement.Api.Controllers;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Invoices;
using RentalManagement.Application.Validators.Invoices;
using RentalManagement.Domain.Enums;
using Xunit;

namespace RentalManagement.Tests.Controllers;

public sealed class InvoicesControllerUnitTests
{
    private readonly Mock<IRentInvoiceService> _serviceMock = new();
    private readonly Mock<IValidator<RentInvoiceCreateDto>> _validatorMock = new();

    private InvoicesController CreateController(string actor = "manager")
    {
        var controller = new InvoicesController(_serviceMock.Object, _validatorMock.Object);
        var user = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, actor)], "mock"));
        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = user }
        };
        return controller;
    }

    [Fact]
    public async Task GetAll_ReturnsOk_WithPagedInvoices()
    {
        var paging = new PagedQuery();
        var items = new List<RentInvoiceReadDto>
        {
            new() { Id = 1, LeaseId = 2, Amount = 1500m, Status = InvoiceStatus.Open, Type = ChargeType.Rent }
        };
        _serviceMock
            .Setup(s => s.GetPagedAsync(paging, It.IsAny<RentInvoiceFilter>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PagedResult<RentInvoiceReadDto> { Items = items, Total = 1 });

        var result = await CreateController().GetAll(paging, leaseId: 2, cancellationToken: TestContext.Current.CancellationToken);

        var ok = result.Result as OkObjectResult;
        ok.Should().NotBeNull();
        ok!.Value.Should().BeEquivalentTo(new PagedResult<RentInvoiceReadDto> { Items = items, Total = 1 });
    }

    [Fact]
    public async Task GetById_ReturnsNotFound_WhenMissing_AndOk_WhenPresent()
    {
        _serviceMock.Setup(s => s.GetByIdAsync(99, It.IsAny<CancellationToken>())).ReturnsAsync((RentInvoiceReadDto?)null);
        var missing = await CreateController().GetById(99, TestContext.Current.CancellationToken);
        missing.Result.Should().BeOfType<NotFoundResult>();

        var dto = new RentInvoiceReadDto { Id = 5, LeaseId = 2, Amount = 250m };
        _serviceMock.Setup(s => s.GetByIdAsync(5, It.IsAny<CancellationToken>())).ReturnsAsync(dto);
        var found = await CreateController().GetById(5, TestContext.Current.CancellationToken);
        (found.Result as OkObjectResult)!.Value.Should().Be(dto);
    }

    [Fact]
    public async Task GetLeaseBalance_ReturnsOk()
    {
        var balance = new LeaseLedgerBalanceDto { LeaseId = 3, TotalCharged = 2000m, TotalPaid = 1200m, BalanceDue = 800m };
        _serviceMock.Setup(s => s.GetLeaseBalanceAsync(3, It.IsAny<CancellationToken>())).ReturnsAsync(balance);

        var result = await CreateController().GetLeaseBalance(3, TestContext.Current.CancellationToken);

        (result.Result as OkObjectResult)!.Value.Should().Be(balance);
    }

    [Fact]
    public async Task Create_ReturnsBadRequest_WhenInvalid_AndCreated_WhenValid()
    {
        var dto = new RentInvoiceCreateDto
        {
            LeaseId = 1,
            Type = ChargeType.Rent,
            BillingPeriodStart = new DateOnly(2026, 7, 1),
            BillingPeriodEnd = new DateOnly(2026, 7, 31),
            DueDate = new DateOnly(2026, 7, 5),
            Amount = 1800m
        };

        _validatorMock.Setup(v => v.ValidateAsync(dto, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new ValidationResult([new ValidationFailure("Amount", "bad")]));
        var invalid = await CreateController().Create(dto, TestContext.Current.CancellationToken);
        invalid.Result.Should().BeOfType<BadRequestObjectResult>();

        var createdDto = new RentInvoiceReadDto { Id = 10, LeaseId = 1, Amount = 1800m };
        _validatorMock.Setup(v => v.ValidateAsync(dto, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new ValidationResult());
        _serviceMock.Setup(s => s.CreateAsync(dto, "manager", It.IsAny<CancellationToken>()))
            .ReturnsAsync(createdDto);

        var created = await CreateController().Create(dto, TestContext.Current.CancellationToken);
        var createdAt = created.Result as CreatedAtActionResult;
        createdAt.Should().NotBeNull();
        createdAt!.ActionName.Should().Be(nameof(InvoicesController.GetById));
        createdAt.Value.Should().Be(createdDto);
    }

    [Fact]
    public async Task Void_ReturnsNotFound_WhenMissing_AndOk_WhenVoided()
    {
        var req = new RentInvoiceVoidDto { ConcurrencyStamp = Guid.NewGuid() };
        _serviceMock.Setup(s => s.VoidAsync(42, req, "manager", It.IsAny<CancellationToken>()))
            .ReturnsAsync((RentInvoiceReadDto?)null);
        var missing = await CreateController().Void(42, req, TestContext.Current.CancellationToken);
        missing.Result.Should().BeOfType<NotFoundResult>();

        var voided = new RentInvoiceReadDto { Id = 7, Status = InvoiceStatus.Void };
        _serviceMock.Setup(s => s.VoidAsync(7, req, "manager", It.IsAny<CancellationToken>()))
            .ReturnsAsync(voided);
        var ok = await CreateController().Void(7, req, TestContext.Current.CancellationToken);
        (ok.Result as OkObjectResult)!.Value.Should().Be(voided);
    }

    [Fact]
    public void RentInvoiceCreateDtoValidator_ValidatesRequiredFields()
    {
        var validator = new RentInvoiceCreateDtoValidator();
        validator.Validate(new RentInvoiceCreateDto
        {
            LeaseId = 1,
            BillingPeriodStart = new DateOnly(2026, 7, 1),
            BillingPeriodEnd = new DateOnly(2026, 7, 31),
            DueDate = new DateOnly(2026, 7, 5),
            Amount = 1000m
        }).IsValid.Should().BeTrue();

        validator.Validate(new RentInvoiceCreateDto
        {
            LeaseId = 0,
            BillingPeriodStart = new DateOnly(2026, 8, 1),
            BillingPeriodEnd = new DateOnly(2026, 7, 31),
            DueDate = new DateOnly(2026, 8, 5),
            Amount = 0m
        }).IsValid.Should().BeFalse();

        validator.Validate(new RentInvoiceCreateDto
        {
            LeaseId = 1,
            Type = ChargeType.DepositRefund,
            BillingPeriodStart = new DateOnly(2026, 7, 1),
            BillingPeriodEnd = new DateOnly(2026, 7, 31),
            DueDate = new DateOnly(2026, 7, 5),
            Amount = 500m
        }).IsValid.Should().BeFalse();
    }
}
