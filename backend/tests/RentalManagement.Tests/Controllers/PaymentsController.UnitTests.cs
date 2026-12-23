using System.Collections.Generic;
using System.Security.Claims;
using System.Threading.Tasks;
using FluentAssertions;
using FluentValidation;
using FluentValidation.Results;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;
using RentalManagement.Api.Controllers;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Contracts;
using Xunit;

namespace RentalManagement.Tests.Controllers
{
    public class PaymentsControllerUnitTests
    {
        private readonly Mock<IPaymentService> _serviceMock = new();
        private readonly Mock<IValidator<PaymentCreateDto>> _validatorMock = new();
        private readonly Mock<IValidator<PaymentUpdateDto>> _updateValidatorMock = new();

        private PaymentsController CreateController(string actor = "testuser")
        {
            var controller = new PaymentsController(
                _serviceMock.Object,
                _validatorMock.Object,
                _updateValidatorMock.Object);

            var user = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.Name, actor) }, "mock"));
            controller.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } };

            return controller;
        }

        [Fact]
        public async Task GetForLease_ReturnsOk_WithPayments()
        {
            // Arrange
            var paging = new PagedQuery();
            var payments = new List<PaymentReadDto> { new() { Id = 1, LeaseId = 1, Amount = 100m } };
            _serviceMock.Setup(s => s.GetForLeaseAsync(paging, 1, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new PagedResult<PaymentReadDto> { Items = payments, Total = payments.Count });

            var controller = CreateController();

            // Act
            var result = await controller.GetForLease(paging, 1, TestContext.Current.CancellationToken);

            // Assert
            var ok = result.Result as OkObjectResult;
            ok.Should().NotBeNull();
            ok!.Value.Should().BeEquivalentTo(new PagedResult<PaymentReadDto>
            {
                Items = payments,
                Total = payments.Count
            });
        }

        [Fact]
        public async Task GetAll_ReturnsOk_WithPagedPayments()
        {
            var expected = new PagedResult<PaymentReadDto>
            {
                Items = new[] { new PaymentReadDto { Id = 1, LeaseId = 1, Amount = 500m } },
                Page = 1,
                PageSize = 20,
                Total = 1
            };
            _serviceMock.Setup(s => s.GetPagedAsync(
                    It.IsAny<PagedQuery>(), It.IsAny<PaymentFilter?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(expected);

            var result = await CreateController().GetAll(
                new PagedQuery(), cancellationToken: TestContext.Current.CancellationToken);

            var ok = result.Result.Should().BeOfType<OkObjectResult>().Subject;
            ok.Value.Should().BeSameAs(expected);
        }

        [Fact]
        public async Task GetSummary_ReturnsOk_WithSummaryDto()
        {
            var summary = new PaymentSummaryDto { Collected = 1200m, Pending = 300m, Overdue = 0m, PaymentCount = 2 };
            _serviceMock.Setup(s => s.GetSummaryAsync(
                    It.IsAny<PaymentFilter?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(summary);

            var result = await CreateController().GetSummary(
                cancellationToken: TestContext.Current.CancellationToken);

            var ok = result.Result.Should().BeOfType<OkObjectResult>().Subject;
            ok.Value.Should().BeSameAs(summary);
        }

        [Fact]
        public async Task GetTotalPaid_ReturnsOk_WithTotal()
        {
            _serviceMock.Setup(s => s.GetTotalPaidAsync(1, It.IsAny<CancellationToken>())).ReturnsAsync(123.45m);

            var controller = CreateController();

            var result = await controller.GetTotalPaid(1, TestContext.Current.CancellationToken);

            var ok = result.Result as OkObjectResult;
            ok.Should().NotBeNull();
            ok!.Value.Should().Be(123.45m);
        }

        [Fact]
        public async Task GetById_ReturnsOk_WithPaymentIncludingLeaseId()
        {
            var payment = new PaymentReadDto
            {
                Id = 7,
                LeaseId = 3,
                Amount = 125.50m,
                Reference = "REF-7"
            };
            _serviceMock.Setup(s => s.GetByIdAsync(7, It.IsAny<CancellationToken>())).ReturnsAsync(payment);

            var result = await CreateController().GetById(7, TestContext.Current.CancellationToken);

            var ok = result.Result.Should().BeOfType<OkObjectResult>().Subject;
            ok.Value.Should().BeSameAs(payment);
            payment.LeaseId.Should().Be(3);
        }

        [Fact]
        public async Task GetById_ReturnsNotFound_WhenMissing()
        {
            _serviceMock.Setup(s => s.GetByIdAsync(99, It.IsAny<CancellationToken>())).ReturnsAsync((PaymentReadDto?)null);

            var result = await CreateController().GetById(99, TestContext.Current.CancellationToken);

            result.Result.Should().BeOfType<NotFoundResult>();
        }

        [Fact]
        public async Task Create_ReturnsBadRequest_WhenValidationFails()
        {
            var dto = new PaymentCreateDto { LeaseId = 1, Amount = -1m };
            _validatorMock.Setup(v => v.ValidateAsync(dto, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new ValidationResult(new[] { new ValidationFailure("Amount", "Invalid") }));

            var controller = CreateController();

            var result = await controller.Create(dto, cancellationToken: TestContext.Current.CancellationToken);

            result.Result.Should().BeOfType<BadRequestObjectResult>();
        }

        [Fact]
        public async Task Create_ReturnsCreatedAtAction_WhenValid()
        {
            var dto = new PaymentCreateDto { LeaseId = 1, Amount = 100m };
            var created = new PaymentReadDto { Id = 7, LeaseId = 1, Amount = 100m };

            _validatorMock.Setup(v => v.ValidateAsync(dto, It.IsAny<CancellationToken>())).ReturnsAsync(new ValidationResult());
            _serviceMock.Setup(s => s.CreateAsync(dto, "testuser", It.IsAny<CancellationToken>(), It.IsAny<string?>())).ReturnsAsync(created);

            var controller = CreateController();

            var result = await controller.Create(dto, cancellationToken: TestContext.Current.CancellationToken);

            var createdAt = result.Result as CreatedAtActionResult;
            createdAt.Should().NotBeNull();
            createdAt!.ActionName.Should().Be(nameof(PaymentsController.GetForLease));
            createdAt.Value.Should().BeEquivalentTo(created);
        }

        [Fact]
        public async Task Update_ReturnsNotFound_WhenPaymentMissing()
        {
            var dto = new PaymentUpdateDto { Amount = 50m };
            _updateValidatorMock.Setup(v => v.ValidateAsync(dto, It.IsAny<CancellationToken>())).ReturnsAsync(new ValidationResult());
            _serviceMock.Setup(s => s.UpdateAsync(99, dto, "testuser", It.IsAny<CancellationToken>())).ReturnsAsync((PaymentReadDto?)null);

            var result = await CreateController().Update(99, dto, TestContext.Current.CancellationToken);

            result.Result.Should().BeOfType<NotFoundResult>();
        }

        [Fact]
        public async Task Delete_ReturnsNoContent_WhenDeleted()
        {
            _serviceMock.Setup(s => s.DeleteAsync(7, "testuser", It.IsAny<CancellationToken>())).ReturnsAsync(true);

            var result = await CreateController().Delete(7, TestContext.Current.CancellationToken);

            result.Should().BeOfType<NoContentResult>();
        }
    }
}
