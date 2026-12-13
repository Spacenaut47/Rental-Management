using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Api.Security;
using RentalManagement.Application.Contracts;
using FluentValidation;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = Policies.StaffAndUp)]
public class PropertiesController : ControllerBase
{
    private readonly IPropertyService _service;
    private readonly IValidator<PropertyCreateDto> _createValidator;

    public PropertiesController(IPropertyService service, IValidator<PropertyCreateDto> createValidator)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _createValidator = createValidator ?? throw new ArgumentNullException(nameof(createValidator));
    }

    [HttpGet]
    [ProducesResponseType(typeof(PagedResult<PropertyReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<PropertyReadDto>>> GetAll(
        [FromQuery] PagedQuery paging,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetAllAsync(paging, cancellationToken));

    [HttpGet("{id:int}")]
    public async Task<ActionResult<PropertyReadDto>> GetById(int id, CancellationToken cancellationToken = default)
    {
        var result = await _service.GetByIdAsync(id, cancellationToken);
        return result is null ? NotFound() : Ok(result);
    }

    [HttpPost]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<PropertyReadDto>> Create(
        PropertyCreateDto dto,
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
    public async Task<ActionResult<PropertyReadDto>> Update(
        int id,
        PropertyUpdateDto dto,
        CancellationToken cancellationToken = default)
    {
        var result = await _createValidator.ValidateAsync(dto, cancellationToken);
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
