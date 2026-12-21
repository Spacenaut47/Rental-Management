using System.Security.Claims;
using RentalManagement.Application.Dtos.Auth;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.TenantInvitations;
using RentalManagement.Api.Security;
using RentalManagement.Application.Contracts;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/tenant-invitations")]
public class TenantInvitationsController : ControllerBase
{
    private readonly ITenantInvitationService _service;
    private readonly IValidator<TenantInvitationCreateDto> _createValidator;
    private readonly IValidator<TenantInvitationAcceptDto> _acceptValidator;
    private readonly IHostEnvironment _environment;

    public TenantInvitationsController(
        ITenantInvitationService service,
        IValidator<TenantInvitationCreateDto> createValidator,
        IValidator<TenantInvitationAcceptDto> acceptValidator,
        IHostEnvironment environment)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _createValidator = createValidator ?? throw new ArgumentNullException(nameof(createValidator));
        _acceptValidator = acceptValidator ?? throw new ArgumentNullException(nameof(acceptValidator));
        _environment = environment ?? throw new ArgumentNullException(nameof(environment));
    }

    [HttpGet]
    [Authorize(Policy = Policies.ManagerAndUp)]
    [ProducesResponseType(typeof(PagedResult<TenantInvitationReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<TenantInvitationReadDto>>> GetAll(
        [FromQuery] PagedQuery paging,
        [FromQuery] int? tenantId,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetAllAsync(paging, tenantId, cancellationToken));

    [HttpPost]
    [Authorize(Policy = Policies.ManagerAndUp)]
    [ProducesResponseType(typeof(TenantInvitationCreatedDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<TenantInvitationCreatedDto>> Create(
        TenantInvitationCreateDto dto,
        CancellationToken cancellationToken = default)
    {
        var validation = await _createValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var created = await _service.CreateAsync(dto.TenantId, actor, cancellationToken);

        return CreatedAtAction(nameof(GetAll), new { tenantId = created.TenantId }, created);
    }

    [HttpPost("{id:int}/resend")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    [ProducesResponseType(typeof(TenantInvitationCreatedDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<TenantInvitationCreatedDto>> Resend(
        int id,
        CancellationToken cancellationToken = default)
    {
        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var resent = await _service.ResendAsync(id, actor, cancellationToken);
        return resent is null ? NotFound() : Ok(resent);
    }

    [HttpPost("{id:int}/revoke")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<IActionResult> Revoke(int id, CancellationToken cancellationToken = default)
    {
        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        return await _service.RevokeAsync(id, actor, cancellationToken) ? NoContent() : NotFound();
    }

    [HttpGet("validate")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(TenantInvitationValidationDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<TenantInvitationValidationDto>> Validate(
        [FromQuery] string token,
        CancellationToken cancellationToken = default)
    {
        var result = await _service.ValidateAsync(token, cancellationToken);
        return result is null
            ? BadRequest(new { message = "Invitation is invalid or has expired." })
            : Ok(result);
    }

    [HttpPost("accept")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> Accept(
        TenantInvitationAcceptDto dto,
        CancellationToken cancellationToken = default)
    {
        var validation = await _acceptValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var session = await _service.AcceptAsync(dto, cancellationToken);
        AuthCookies.AppendRefreshToken(
            Response,
            session.RefreshToken,
            session.RefreshTokenExpiresAtUtc,
            _environment);
        return Ok(session.Response);
    }
}
