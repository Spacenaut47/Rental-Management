using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Tenants;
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
public class TenantsController : ControllerBase
{
    private readonly ITenantService _service;
    private readonly IValidator<TenantCreateDto> _validator;

    public TenantsController(ITenantService service, IValidator<TenantCreateDto> validator)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _validator = validator ?? throw new ArgumentNullException(nameof(validator));
    }

    [HttpGet]
    [ProducesResponseType(typeof(PagedResult<TenantReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<TenantReadDto>>> GetAll(
        [FromQuery] PagedQuery paging,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetAllAsync(paging, cancellationToken));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<TenantReadDto>> GetById(int id, CancellationToken cancellationToken = default)
    {
        var t = await _service.GetByIdAsync(id, cancellationToken);
        return t is null ? NotFound() : Ok(t);
    }

    [HttpPost]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<TenantReadDto>> Create(
        TenantCreateDto dto,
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
    public async Task<ActionResult<TenantReadDto>> Update(
        int id,
        TenantUpdateDto dto,
        CancellationToken cancellationToken = default)
    {
        var result = await _validator.ValidateAsync(dto, cancellationToken);
        if (!result.IsValid) return BadRequest(result.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var updated = await _service.UpdateAsync(id, dto, actor, cancellationToken);
        return updated is null ? NotFound() : Ok(updated);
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
