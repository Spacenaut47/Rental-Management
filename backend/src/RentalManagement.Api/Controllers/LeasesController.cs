using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Api.Security;
using RentalManagement.Application.Contracts;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = Policies.StaffAndUp)]
public class LeasesController : ControllerBase
{
    private readonly ILeaseService _service;
    private readonly IValidator<LeaseCreateDto> _validator;

    public LeasesController(ILeaseService service, IValidator<LeaseCreateDto> validator)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _validator = validator ?? throw new ArgumentNullException(nameof(validator));
    }

    [HttpGet]
    [ProducesResponseType(typeof(PagedResult<LeaseReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<LeaseReadDto>>> GetAll(
        [FromQuery] PagedQuery paging,
        [FromQuery] int? unitId,
        [FromQuery] int? tenantId,
        [FromQuery] bool? active,
        [FromQuery] int? propertyId = null,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetAllAsync(paging, unitId, tenantId, active, propertyId, cancellationToken));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<LeaseReadDto>> GetById(int id, CancellationToken cancellationToken = default)
    {
        var lease = await _service.GetByIdAsync(id, cancellationToken);
        return lease is null ? NotFound() : Ok(lease);
    }

    [HttpPost]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<LeaseReadDto>> Create(
        LeaseCreateDto dto,
        CancellationToken cancellationToken = default)
    {
        var result = await _validator.ValidateAsync(dto, cancellationToken);
        if (!result.IsValid) return BadRequest(result.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var created = await _service.CreateAsync(dto, actor, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<LeaseReadDto>> Update(
        int id,
        LeaseUpdateDto dto,
        CancellationToken cancellationToken = default)
    {
        // reuse the same validator rules for base fields
        var baseDto = new LeaseCreateDto
        {
            UnitId = dto.UnitId,
            TenantId = dto.TenantId,
            Tenants = dto.Tenants,
            StartDateUtc = dto.StartDateUtc,
            EndDateUtc = dto.EndDateUtc,
            MonthlyRent = dto.MonthlyRent,
            SecurityDeposit = dto.SecurityDeposit
        };
        var result = await _validator.ValidateAsync(baseDto, cancellationToken);
        if (!result.IsValid) return BadRequest(result.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var updated = await _service.UpdateAsync(id, dto, actor, cancellationToken);
        return updated is null ? NotFound() : Ok(updated);
    }

    [HttpPost("{id:int}/toggle-active")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    [ProducesResponseType(typeof(LeaseReadDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<LeaseReadDto>> ToggleActive(
        int id,
        CancellationToken cancellationToken = default)
    {
        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var toggled = await _service.ToggleActiveAsync(id, actor, cancellationToken);
        return toggled is null ? NotFound() : Ok(toggled);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.AdminOnly)]
    public async Task<IActionResult> Delete(int id, CancellationToken cancellationToken = default)
    {
        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var ok = await _service.DeleteAsync(id, actor, cancellationToken);
        return ok ? NoContent() : NotFound();
    }
}
