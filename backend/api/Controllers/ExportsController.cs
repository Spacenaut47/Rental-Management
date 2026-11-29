using System.Text;
using backend.Dtos.Exports;
using backend.Security;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = Policies.StaffAndUp)]
public class ExportsController : ControllerBase
{
    private readonly IExportService _service;

    public ExportsController(IExportService service)
        => _service = service ?? throw new ArgumentNullException(nameof(service));

    [HttpGet("audit")]
    [Authorize(Policy = Policies.AdminOnly)]
    [Produces("text/csv")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public Task<IActionResult> ExportAudit(
        [FromQuery] ExportQuery query,
        CancellationToken cancellationToken = default)
        => Export("audit", query, cancellationToken);

    [HttpGet("{entity}")]
    [Produces("text/csv")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Export(
        string entity,
        [FromQuery] ExportQuery query,
        CancellationToken cancellationToken = default)
    {
        if (!ExportEntities.IsSupported(entity))
            return BadRequest($"Unsupported export entity '{entity}'.");

        var result = await _service.ExportAsync(entity, query ?? new ExportQuery(), cancellationToken);
        return File(Encoding.UTF8.GetBytes(result.Content), "text/csv", result.FileName);
    }
}
