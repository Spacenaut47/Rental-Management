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
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Contracts;
using Xunit;

namespace RentalManagement.Tests.Controllers
{
    public class MaintenanceControllerUnitTests
    {
        private readonly Mock<IMaintenanceService> _serviceMock = new();
        private readonly Mock<IValidator<MaintenanceCreateDto>> _createValidatorMock = new();
        private readonly Mock<IValidator<MaintenanceUpdateDto>> _updateValidatorMock = new();

        private MaintenanceController CreateController(string actor = "testuser")
        {
            var controller = new MaintenanceController(_serviceMock.Object, _createValidatorMock.Object, _updateValidatorMock.Object);

            var user = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.Name, actor) }, "mock"));
            controller.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } };

            return controller;
        }

        [Fact]
        public async Task Get_ReturnsOk_WithItems()
        {
            var paging = new PagedQuery();
            var items = new List<MaintenanceReadDto> { new() { Id = 1, PropertyId = 1, Title = "T1" } };
            _serviceMock.Setup(s => s.GetAsync(paging, null, null, null, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new PagedResult<MaintenanceReadDto> { Items = items, Total = items.Count });

            var controller = CreateController();

            var result = await controller.Get(paging, null, null, null, TestContext.Current.CancellationToken);

            var ok = result.Result as OkObjectResult;
            ok.Should().NotBeNull();
            ok!.Value.Should().BeEquivalentTo(new PagedResult<MaintenanceReadDto>
            {
                Items = items,
                Total = items.Count
            });
        }

        [Fact]
        public async Task GetById_ReturnsNotFound_WhenMissing()
        {
            _serviceMock.Setup(s => s.GetByIdAsync(99, It.IsAny<CancellationToken>())).ReturnsAsync((MaintenanceReadDto?)null);

            var controller = CreateController();

            var result = await controller.GetById(99, TestContext.Current.CancellationToken);

            result.Result.Should().BeOfType<NotFoundResult>();
        }

        [Fact]
        public async Task Create_ReturnsBadRequest_WhenInvalid()
        {
            var dto = new MaintenanceCreateDto { PropertyId = 1, Title = "" };
            _createValidatorMock.Setup(v => v.ValidateAsync(dto, It.IsAny<CancellationToken>())).ReturnsAsync(new ValidationResult(new[] { new ValidationFailure("Title", "Required") }));

            var controller = CreateController();

            var result = await controller.Create(dto, TestContext.Current.CancellationToken);

            result.Result.Should().BeOfType<BadRequestObjectResult>();
        }

        [Fact]
        public async Task Create_ReturnsCreatedAtAction_WhenValid()
        {
            var dto = new MaintenanceCreateDto { PropertyId = 1, Title = "Fix" };
            var created = new MaintenanceReadDto { Id = 1, PropertyId = 1, Title = "Fix" };

            _createValidatorMock.Setup(v => v.ValidateAsync(dto, It.IsAny<CancellationToken>())).ReturnsAsync(new ValidationResult());
            _serviceMock.Setup(s => s.CreateAsync(dto, "testuser", It.IsAny<CancellationToken>())).ReturnsAsync(created);

            var controller = CreateController();

            var result = await controller.Create(dto, TestContext.Current.CancellationToken);

            var createdAt = result.Result as CreatedAtActionResult;
            createdAt.Should().NotBeNull();
            createdAt!.ActionName.Should().Be(nameof(MaintenanceController.GetById));
            createdAt.Value.Should().BeEquivalentTo(created);
        }

        [Fact]
        public async Task Update_ReturnsNotFound_WhenMissing()
        {
            var dto = new MaintenanceUpdateDto { Title = "X" };
            _updateValidatorMock.Setup(v => v.ValidateAsync(dto, It.IsAny<CancellationToken>())).ReturnsAsync(new ValidationResult());
            _serviceMock.Setup(s => s.UpdateAsync(1, dto, "testuser", It.IsAny<CancellationToken>())).ReturnsAsync((MaintenanceReadDto?)null);

            var controller = CreateController();

            var result = await controller.Update(1, dto, TestContext.Current.CancellationToken);

            result.Result.Should().BeOfType<NotFoundResult>();
        }

        [Fact]
        public async Task Update_ReturnsOk_WhenUpdated()
        {
            var dto = new MaintenanceUpdateDto { Title = "X" };
            var updated = new MaintenanceReadDto { Id = 2, PropertyId = 1, Title = "X" };
            _updateValidatorMock.Setup(v => v.ValidateAsync(dto, It.IsAny<CancellationToken>())).ReturnsAsync(new ValidationResult());

            _serviceMock.Setup(s => s.UpdateAsync(2, dto, "testuser", It.IsAny<CancellationToken>())).ReturnsAsync(updated);

            var controller = CreateController();

            var result = await controller.Update(2, dto, TestContext.Current.CancellationToken);

            var ok = result.Result as OkObjectResult;
            ok.Should().NotBeNull();
            ok!.Value.Should().BeEquivalentTo(updated);
        }

        [Fact]
        public async Task Delete_ReturnsNoContent_WhenDeleted()
        {
            _serviceMock.Setup(s => s.DeleteAsync(1, "testuser", It.IsAny<CancellationToken>())).ReturnsAsync(true);

            var controller = CreateController();

            var result = await controller.Delete(1, TestContext.Current.CancellationToken);

            result.Should().BeOfType<NoContentResult>();
        }

        [Fact]
        public async Task Delete_ReturnsNotFound_WhenMissing()
        {
            _serviceMock.Setup(s => s.DeleteAsync(1, "testuser", It.IsAny<CancellationToken>())).ReturnsAsync(false);

            var controller = CreateController();

            var result = await controller.Delete(1, TestContext.Current.CancellationToken);

            result.Should().BeOfType<NotFoundResult>();
        }
    }
}
