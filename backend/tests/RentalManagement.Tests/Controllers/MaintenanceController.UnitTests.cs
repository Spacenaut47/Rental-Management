using System.Collections.Generic;
using System.Reflection;
using System.Security.Claims;
using System.Threading.Tasks;
using FluentAssertions;
using FluentValidation;
using FluentValidation.Results;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Moq;
using RentalManagement.Api.Controllers;
using RentalManagement.Api.Security;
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

        [Fact]
        public async Task UploadAttachment_ReturnsBadRequest_WhenFileIsEmpty()
        {
            var controller = CreateController();
            var file = new Mock<IFormFile>();
            file.SetupGet(f => f.Length).Returns(0);

            var result = await controller.UploadAttachment(
                1, file.Object, TestContext.Current.CancellationToken);

            result.Result.Should().BeOfType<BadRequestObjectResult>();
        }

        [Fact]
        public async Task UploadAttachment_ReturnsCreatedAtAction_WhenServiceCreates()
        {
            var created = new MaintenanceAttachmentDto
            {
                Id = 2,
                MaintenanceRequestId = 1,
                FileName = "photo.png",
                ContentType = "image/png",
                SizeBytes = 4
            };
            _serviceMock
                .Setup(s => s.UploadAttachmentAsync(
                    1, It.IsAny<MaintenanceAttachmentUploadDto>(), "testuser",
                    It.IsAny<CancellationToken>()))
                .ReturnsAsync(created);

            var file = new Mock<IFormFile>();
            file.SetupGet(f => f.Length).Returns(4);
            file.SetupGet(f => f.FileName).Returns("photo.png");
            file.SetupGet(f => f.ContentType).Returns("image/png");
            file.Setup(f => f.OpenReadStream())
                .Returns(() => new MemoryStream([0x89, 0x50, 0x4E, 0x47]));

            var controller = CreateController();
            var result = await controller.UploadAttachment(
                1, file.Object, TestContext.Current.CancellationToken);

            var createdAt = result.Result as CreatedAtActionResult;
            createdAt.Should().NotBeNull();
            createdAt!.ActionName.Should().Be(nameof(MaintenanceController.GetAttachment));
            createdAt.Value.Should().BeEquivalentTo(created);
        }

        [Fact]
        public async Task GetAttachment_ReturnsFile_WhenFound()
        {
            _serviceMock
                .Setup(s => s.GetAttachmentContentAsync(1, 2, It.IsAny<CancellationToken>()))
                .ReturnsAsync(new MaintenanceAttachmentContentDto
                {
                    Content = [1, 2, 3],
                    ContentType = "image/png",
                    FileName = "photo.png"
                });

            var controller = CreateController();
            var result = await controller.GetAttachment(
                1, 2, TestContext.Current.CancellationToken);

            var file = result.Should().BeOfType<FileContentResult>().Subject;
            file.ContentType.Should().Be("image/png");
            file.FileDownloadName.Should().Be("photo.png");
        }

        [Fact]
        public async Task GetAttachment_ReturnsNotFound_WhenMissing()
        {
            _serviceMock
                .Setup(s => s.GetAttachmentContentAsync(1, 2, It.IsAny<CancellationToken>()))
                .ReturnsAsync((MaintenanceAttachmentContentDto?)null);

            var controller = CreateController();
            var result = await controller.GetAttachment(
                1, 2, TestContext.Current.CancellationToken);

            result.Should().BeOfType<NotFoundResult>();
        }

        [Fact]
        public async Task DeleteAttachment_ReturnsNoContent_WhenDeleted()
        {
            _serviceMock
                .Setup(s => s.DeleteAttachmentAsync(1, 2, "testuser", It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);

            var controller = CreateController();
            var result = await controller.DeleteAttachment(
                1, 2, TestContext.Current.CancellationToken);

            result.Should().BeOfType<NoContentResult>();
        }

        [Fact]
        public async Task DeleteAttachment_ReturnsNotFound_WhenMissing()
        {
            _serviceMock
                .Setup(s => s.DeleteAttachmentAsync(1, 2, "testuser", It.IsAny<CancellationToken>()))
                .ReturnsAsync(false);

            var controller = CreateController();
            var result = await controller.DeleteAttachment(
                1, 2, TestContext.Current.CancellationToken);

            result.Should().BeOfType<NotFoundResult>();
        }

        [Fact]
        public async Task UploadAttachment_ReturnsNotFound_WhenRequestMissing()
        {
            _serviceMock
                .Setup(s => s.UploadAttachmentAsync(
                    404, It.IsAny<MaintenanceAttachmentUploadDto>(), "testuser",
                    It.IsAny<CancellationToken>()))
                .ReturnsAsync((MaintenanceAttachmentDto?)null);

            var file = new Mock<IFormFile>();
            file.SetupGet(f => f.Length).Returns(4);
            file.SetupGet(f => f.FileName).Returns("photo.png");
            file.SetupGet(f => f.ContentType).Returns("image/png");
            file.Setup(f => f.OpenReadStream())
                .Returns(() => new MemoryStream([0x89, 0x50, 0x4E, 0x47]));

            var controller = CreateController();
            var result = await controller.UploadAttachment(
                404, file.Object, TestContext.Current.CancellationToken);

            result.Result.Should().BeOfType<NotFoundResult>();
        }

        [Fact]
        public async Task UploadAttachment_ReturnsBadRequest_WhenFileIsNull()
        {
            var controller = CreateController();

            var result = await controller.UploadAttachment(
                1, null!, TestContext.Current.CancellationToken);

            result.Result.Should().BeOfType<BadRequestObjectResult>();
        }

        [Fact]
        public async Task GetAttachments_ReturnsOk_WithMetadata()
        {
            var attachments = new List<MaintenanceAttachmentDto>
            {
                new()
                {
                    Id = 2,
                    MaintenanceRequestId = 1,
                    FileName = "photo.png",
                    ContentType = "image/png",
                    SizeBytes = 4
                }
            };
            _serviceMock
                .Setup(s => s.GetAttachmentsAsync(1, It.IsAny<CancellationToken>()))
                .ReturnsAsync(attachments);

            var controller = CreateController();
            var result = await controller.GetAttachments(
                1, TestContext.Current.CancellationToken);

            var ok = result.Result.Should().BeOfType<OkObjectResult>().Subject;
            ok.Value.Should().BeEquivalentTo(attachments);
        }

        [Fact]
        public void AttachmentDeletion_AllowsStaff_WhileRequestDeletionStaysAdminOnly()
        {
            var deleteAttachment = typeof(MaintenanceController)
                .GetMethod(nameof(MaintenanceController.DeleteAttachment))!;
            var deleteRequest = typeof(MaintenanceController)
                .GetMethod(nameof(MaintenanceController.Delete))!;

            deleteAttachment.GetCustomAttribute<AuthorizeAttribute>()!.Policy
                .Should().Be(Policies.StaffAndUp);
            deleteRequest.GetCustomAttribute<AuthorizeAttribute>()!.Policy
                .Should().Be(Policies.AdminOnly);
        }
    }
}
