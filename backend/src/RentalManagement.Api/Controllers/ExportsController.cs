using RentalManagement.Application.Dtos.Exports;
using RentalManagement.Api.Security;
using RentalManagement.Application.Common;
using RentalManagement.Application.Contracts;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace RentalManagement.Api.Controllers;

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
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public Task<IActionResult> ExportAudit(
        [FromQuery] ExportQuery query,
        CancellationToken cancellationToken = default)
        => Export("audit", query, cancellationToken);

    [HttpGet("{entity}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Export(
        string entity,
        [FromQuery] ExportQuery query,
        CancellationToken cancellationToken = default)
    {
        if (!ExportEntities.IsSupported(entity))
            return BadRequest($"Unsupported export entity '{entity}'.");

        // Stream straight to the response so large exports are never buffered
        // in memory. The row-limit check runs before the first byte is written,
        // so an over-limit export still receives the standard 409 problem.
        // Headers must be set before streaming starts; the service returns the
        // same file-name convention for non-HTTP callers.
        var entityKey = ExportEntities.Normalize(entity);
        var fileName = $"{entityKey}-{DateTime.UtcNow:yyyyMMdd}.csv";
        Response.ContentType = "text/csv";
        Response.Headers.ContentDisposition = $"attachment; filename=\"{fileName}\"";

        await _service.ExportAsync(entity, query ?? new ExportQuery(), Response.Body, cancellationToken);
        return new EmptyResult();
    }
}
