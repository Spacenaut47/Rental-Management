using RentalManagement.Application.Dtos.Search;
using RentalManagement.Api.Security;
using RentalManagement.Application.Contracts;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = Policies.StaffAndUp)]
public class SearchController : ControllerBase
{
    private readonly ISearchService _service;

    public SearchController(ISearchService service)
        => _service = service ?? throw new ArgumentNullException(nameof(service));

    [HttpGet]
    [ProducesResponseType(typeof(IReadOnlyList<GlobalSearchResultDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<GlobalSearchResultDto>>> Search(
        [FromQuery] string? query,
        CancellationToken cancellationToken = default)
        => Ok(await _service.SearchAsync(query, cancellationToken));
}
