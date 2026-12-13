using System.Collections.Generic;
using System.Threading.Tasks;
using FluentAssertions;
using FluentValidation;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using Moq;
using RentalManagement.Api.Controllers;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Application.Contracts;
using Xunit;

namespace RentalManagement.Tests.Controllers;

public class PropertiesControllerTests
{
    private static PropertiesController CreateController(IPropertyService service)
    {
        var validator = new Mock<IValidator<PropertyCreateDto>>();
        validator.Setup(v => v.ValidateAsync(
                It.IsAny<PropertyCreateDto>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new FluentValidation.Results.ValidationResult());
        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, "unittest")], "test"))
        };
        return new PropertiesController(service, validator.Object)
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext }
        };
    }

    [Fact]
    public async Task GetAll_ReturnsOk_WithList()
    {
        // Arrange
        var paging = new PagedQuery();
        var properties = new List<PropertyReadDto>
        {
            new PropertyReadDto { Id = 1, Name = "P1", AddressLine1 = "A1", City = "C", State = "S", Zip = "Z", Country = "X" }
        };
        var mock = new Mock<IPropertyService>();
        mock.Setup(s => s.GetAllAsync(paging, It.IsAny<CancellationToken>())).ReturnsAsync(new PagedResult<PropertyReadDto>
        {
            Items = properties,
            Total = properties.Count
        });

        var controller = CreateController(mock.Object);

        // Act
        var result = await controller.GetAll(paging, TestContext.Current.CancellationToken);

        // Assert
        var ok = result.Result as OkObjectResult;
        ok.Should().NotBeNull();
        ((PagedResult<PropertyReadDto>)ok!.Value!).Items.Should().HaveCount(1);
    }

    [Fact]
    public async Task GetById_ReturnsNotFound_WhenNull()
    {
        // Arrange
        var mock = new Mock<IPropertyService>();
        mock.Setup(s => s.GetByIdAsync(5, It.IsAny<CancellationToken>())).ReturnsAsync((PropertyReadDto?)null);

        var controller = CreateController(mock.Object);

        // Act
        var result = await controller.GetById(5, TestContext.Current.CancellationToken);

        // Assert
        result.Result.Should().BeOfType<NotFoundResult>();
    }

    [Fact]
    public async Task Create_ReturnsCreatedAtAction()
    {
        // Arrange
        var input = new PropertyCreateDto
        {
            Name = "C1",
            AddressLine1 = "A",
            City = "C",
            State = "S",
            Zip = "Z",
            Country = "X"
        };

        var created = new PropertyReadDto { Id = 42, Name = input.Name, AddressLine1 = input.AddressLine1, City = input.City, State = input.State, Zip = input.Zip, Country = input.Country };

        var mock = new Mock<IPropertyService>();
        mock.Setup(s => s.CreateAsync(It.IsAny<PropertyCreateDto>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(created);

        var controller = CreateController(mock.Object);

        // Act
        var result = await controller.Create(input, TestContext.Current.CancellationToken);

        // Assert
        var createdAt = result.Result as CreatedAtActionResult;
        createdAt.Should().NotBeNull();
        createdAt!.RouteValues!["id"].Should().Be(created.Id);
    }

    [Fact]
    public async Task Delete_ReturnsNoContent_OnSuccess()
    {
        // Arrange
        var mock = new Mock<IPropertyService>();
        mock.Setup(s => s.DeleteAsync(7, It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

        var controller = CreateController(mock.Object);

        // Act
        var result = await controller.Delete(7, TestContext.Current.CancellationToken);

        // Assert
        result.Should().BeOfType<NoContentResult>();
    }

    [Fact]
    public async Task Delete_ReturnsNotFound_OnMissing()
    {
        // Arrange
        var mock = new Mock<IPropertyService>();
        mock.Setup(s => s.DeleteAsync(8, It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(false);

        var controller = CreateController(mock.Object);

        // Act
        var result = await controller.Delete(8, TestContext.Current.CancellationToken);

        // Assert
        result.Should().BeOfType<NotFoundResult>();
    }
}
