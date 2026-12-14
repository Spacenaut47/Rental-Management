using System.Globalization;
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
    private readonly TimeProvider _timeProvider;

    public ExportsController(IExportService service, TimeProvider timeProvider)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    [HttpGet("audit")]
    [Authorize(Policy = Policies.AdminOnly)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public Task<IActionResult> ExportAudit(
        [FromQuery] ExportQuery query,
        CancellationToken cancellationToken = default)
        => ExportCoreAsync("audit", query, cancellationToken);

    [HttpGet("{entity}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Export(
        string entity,
        [FromQuery] ExportQuery query,
        CancellationToken cancellationToken = default)
    {
        if (!ExportEntities.IsSupported(entity))
            return BadRequest($"Unsupported export entity '{entity}'.");

        var entityKey = ExportEntities.Normalize(entity);

        // The audit export is admin-only and has its own route. Normalization
        // trims whitespace, so a padded "audit" value must not slip through
        // this staff-level route.
        if (string.Equals(entityKey, "audit", StringComparison.Ordinal))
            return Forbid();

        return await ExportCoreAsync(entityKey, query, cancellationToken);
    }

    private async Task<IActionResult> ExportCoreAsync(
        string entityKey,
        ExportQuery query,
        CancellationToken cancellationToken)
    {
        // Stream straight to the response so large exports are never buffered
        // in memory. The row-limit check runs before the first byte is written,
        // so an over-limit export still receives the standard 409 problem.
        // Headers must be set before streaming starts; the service returns the
        // same file-name convention for non-HTTP callers.
        var today = _timeProvider.GetUtcNow().UtcDateTime;
        var fileName = $"{entityKey}-{today.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}.csv";
        Response.ContentType = "text/csv";
        Response.Headers.ContentDisposition = $"attachment; filename=\"{fileName}\"";

        await _service.ExportAsync(entityKey, query ?? new ExportQuery(), Response.Body, cancellationToken);
        return new EmptyResult();
    }
}
