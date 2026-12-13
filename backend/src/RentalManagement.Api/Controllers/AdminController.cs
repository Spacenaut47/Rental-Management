using RentalManagement.Application.Dtos.Audit;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Api.Security;
using RentalManagement.Application.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = Policies.AdminOnly)]
public class AdminController : ControllerBase
{
    private readonly IAuditLogReader _auditLogs;

    public AdminController(IAuditLogReader auditLogs)
        => _auditLogs = auditLogs ?? throw new ArgumentNullException(nameof(auditLogs));

    [HttpGet("audit")]
    [ProducesResponseType(typeof(PagedResult<AuditLogReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<AuditLogReadDto>>> GetAudit(
        [FromQuery] PagedQuery paging,
        [FromQuery] string? entity,
        CancellationToken cancellationToken = default)
        => Ok(await _auditLogs.GetPagedAsync(paging, entity, cancellationToken));
}
