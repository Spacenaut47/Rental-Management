using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Api.Extensions;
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

    [HttpGet("{id:int}/attachments")]
    [ProducesResponseType(typeof(IReadOnlyList<MaintenanceAttachmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<MaintenanceAttachmentDto>>> GetAttachments(
        int id,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetAttachmentsAsync(id, cancellationToken));

    [HttpPost("{id:int}/attachments")]
    [RequestSizeLimit(8 * 1024 * 1024)]
    [ProducesResponseType(typeof(MaintenanceAttachmentDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MaintenanceAttachmentDto>> UploadAttachment(
        int id,
        [FromForm] IFormFile file,
        CancellationToken cancellationToken = default)
    {
        if (file is null || file.Length == 0)
            return BadRequest("A photo file is required.");

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var created = await _service.UploadAttachmentAsync(
            id, await file.ToMaintenanceAttachmentAsync(cancellationToken), actor, cancellationToken);

        return created is null
            ? NotFound()
            : CreatedAtAction(
                nameof(GetAttachment),
                new { id, attachmentId = created.Id },
                created);
    }

    [HttpGet("{id:int}/attachments/{attachmentId:int}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetAttachment(
        int id,
        int attachmentId,
        CancellationToken cancellationToken = default)
    {
        var attachment = await _service.GetAttachmentContentAsync(
            id, attachmentId, cancellationToken);
        return attachment is null
            ? NotFound()
            : File(attachment.Content, attachment.ContentType, attachment.FileName);
    }

    [HttpDelete("{id:int}/attachments/{attachmentId:int}")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<IActionResult> DeleteAttachment(
        int id,
        int attachmentId,
        CancellationToken cancellationToken = default)
    {
        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var ok = await _service.DeleteAttachmentAsync(id, attachmentId, actor, cancellationToken);
        return ok ? NoContent() : NotFound();
    }
}
