using RentalManagement.Api.Controllers;
using RentalManagement.Application.Dtos.Search;
using RentalManagement.Application.Contracts;
using FluentAssertions;
using Microsoft.AspNetCore.Mvc;
using Moq;
using Xunit;

namespace RentalManagement.Tests.Controllers;

public class SearchControllerUnitTests
{
    [Fact]
    public async Task Search_ReturnsOk_WithResults()
    {
        var results = new List<GlobalSearchResultDto>
        {
            new() { EntityType = "Property", Id = 4, Title = "Garden", Subtitle = "1 Main St, City", Href = "/properties?edit=4" }
        };
        var service = new Mock<ISearchService>();
        service.Setup(s => s.SearchAsync("garden", It.IsAny<CancellationToken>())).ReturnsAsync(results);

        var result = await new SearchController(service.Object)
            .Search("garden", CancellationToken.None);

        result.Result.Should().BeOfType<OkObjectResult>()
            .Which.Value.Should().BeSameAs(results);
        service.Verify(s => s.SearchAsync("garden", It.IsAny<CancellationToken>()), Times.Once);
    }
}
