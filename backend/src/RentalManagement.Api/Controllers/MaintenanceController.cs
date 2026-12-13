using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;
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
public class MaintenanceController : ControllerBase
{
    private readonly IMaintenanceService _service;
    private readonly IValidator<MaintenanceCreateDto> _createValidator;
    private readonly IValidator<MaintenanceUpdateDto> _updateValidator;

    public MaintenanceController(
        IMaintenanceService service,
        IValidator<MaintenanceCreateDto> createValidator,
        IValidator<MaintenanceUpdateDto> updateValidator)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _createValidator = createValidator ?? throw new ArgumentNullException(nameof(createValidator));
        _updateValidator = updateValidator ?? throw new ArgumentNullException(nameof(updateValidator));
    }

    [HttpGet]
    [ProducesResponseType(typeof(PagedResult<MaintenanceReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<MaintenanceReadDto>>> Get(
        [FromQuery] PagedQuery paging,
        [FromQuery] int? propertyId,
        [FromQuery] int? unitId,
        [FromQuery] int? tenantId,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetAsync(paging, propertyId, unitId, tenantId, cancellationToken));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<MaintenanceReadDto>> GetById(int id, CancellationToken cancellationToken = default)
    {
        var item = await _service.GetByIdAsync(id, cancellationToken);
        return item is null ? NotFound() : Ok(item);
    }

    [HttpPost]
    [Authorize(Policy = Policies.StaffAndUp)]
    public async Task<ActionResult<MaintenanceReadDto>> Create(
        MaintenanceCreateDto dto,
        CancellationToken cancellationToken = default)
    {
        var result = await _createValidator.ValidateAsync(dto, cancellationToken);
        if (!result.IsValid) return BadRequest(result.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var created = await _service.CreateAsync(dto, actor, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<MaintenanceReadDto>> Update(
        int id,
        MaintenanceUpdateDto dto,
        CancellationToken cancellationToken = default)
    {
        var validation = await _updateValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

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
