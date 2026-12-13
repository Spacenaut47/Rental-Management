using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Units;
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
public class UnitsController : ControllerBase
{
    private readonly IUnitService _service;
    private readonly IValidator<UnitCreateDto> _validator;

    public UnitsController(IUnitService service, IValidator<UnitCreateDto> validator)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _validator = validator ?? throw new ArgumentNullException(nameof(validator));
    }

    [HttpGet]
    [ProducesResponseType(typeof(PagedResult<UnitReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<UnitReadDto>>> GetAll(
        [FromQuery] PagedQuery paging,
        [FromQuery] int? propertyId,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetAllAsync(paging, propertyId, cancellationToken));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<UnitReadDto>> GetById(int id, CancellationToken cancellationToken = default)
    {
        var u = await _service.GetByIdAsync(id, cancellationToken);
        return u is null ? NotFound() : Ok(u);
    }

    [HttpPost]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<UnitReadDto>> Create(
        UnitCreateDto dto,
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
    public async Task<ActionResult<UnitReadDto>> Update(
        int id,
        UnitUpdateDto dto,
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
