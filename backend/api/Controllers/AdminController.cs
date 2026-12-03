using backend.Dtos.Audit;
using backend.Dtos.Common;
using backend.Security;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = Policies.AdminOnly)]
public class AdminController : ControllerBase
{
    private readonly IAuditLogService _service;

    public AdminController(IAuditLogService service)
        => _service = service ?? throw new ArgumentNullException(nameof(service));

    [HttpGet("audit")]
    [ProducesResponseType(typeof(PagedResult<AuditLogReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<AuditLogReadDto>>> GetAudit(
        [FromQuery] PagedQuery paging,
        [FromQuery] string? entity,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetPagedAsync(paging, entity, cancellationToken));
}
