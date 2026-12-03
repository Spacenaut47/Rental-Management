using backend.Dtos.Common;
using backend.Dtos.Properties;
using backend.Security;
using backend.Services.Interfaces;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers;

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

        var created = await _service.CreateAsync(dto, cancellationToken);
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

        var updated = await _service.UpdateAsync(id, dto, cancellationToken);
        return updated is null ? NotFound() : Ok(updated);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.AdminOnly)]
    public async Task<IActionResult> Delete(int id, CancellationToken cancellationToken = default)
    {
        var ok = await _service.DeleteAsync(id, cancellationToken);
        return ok ? NoContent() : NotFound();
    }
}
