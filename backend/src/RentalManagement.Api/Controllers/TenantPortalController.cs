using System.Security.Claims;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Documents;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Dtos.TenantPortal;
using RentalManagement.Api.Extensions;
using RentalManagement.Api.Security;
using RentalManagement.Application.Contracts;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/tenant-portal")]
[Authorize(Policy = Policies.TenantOnly)]
public class TenantPortalController : ControllerBase
{
    private readonly ITenantPortalService _service;
    private readonly ILeaseAgreementService _agreements;
    private readonly IValidator<TenantMaintenanceCreateDto> _maintenanceValidator;
    private readonly IValidator<TenantPortalProfileUpdateDto> _profileValidator;
    private readonly IValidator<TenantSignAgreementDto> _signValidator;

    public TenantPortalController(
        ITenantPortalService service,
        ILeaseAgreementService agreements,
        IValidator<TenantMaintenanceCreateDto> maintenanceValidator,
        IValidator<TenantPortalProfileUpdateDto> profileValidator,
        IValidator<TenantSignAgreementDto> signValidator)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _agreements = agreements ?? throw new ArgumentNullException(nameof(agreements));
        _maintenanceValidator = maintenanceValidator
            ?? throw new ArgumentNullException(nameof(maintenanceValidator));
        _profileValidator = profileValidator
            ?? throw new ArgumentNullException(nameof(profileValidator));
        _signValidator = signValidator
            ?? throw new ArgumentNullException(nameof(signValidator));
    }

    [HttpGet("profile")]
    [ProducesResponseType(typeof(TenantPortalProfileDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<TenantPortalProfileDto>> GetProfile(
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        return Ok(await _service.GetProfileAsync(userId, cancellationToken));
    }

    [HttpPut("profile")]
    [ProducesResponseType(typeof(TenantPortalProfileDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<TenantPortalProfileDto>> UpdateProfile(
        TenantPortalProfileUpdateDto dto,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var validation = await _profileValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        return Ok(await _service.UpdateProfileAsync(userId, dto, actor, cancellationToken));
    }

    [HttpGet("leases")]
    [ProducesResponseType(typeof(IReadOnlyList<TenantPortalLeaseDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<TenantPortalLeaseDto>>> GetLeases(
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        return Ok(await _service.GetLeasesAsync(userId, cancellationToken));
    }

    [HttpGet("payments")]
    [ProducesResponseType(typeof(PagedResult<TenantPortalPaymentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<TenantPortalPaymentDto>>> GetPayments(
        [FromQuery] PagedQuery paging,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        return Ok(await _service.GetPaymentsAsync(userId, paging, cancellationToken));
    }

    [HttpGet("rent-summary")]
    [ProducesResponseType(typeof(IReadOnlyList<TenantPortalRentSummaryDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<TenantPortalRentSummaryDto>>> GetRentSummary(
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        return Ok(await _service.GetRentSummaryAsync(userId, cancellationToken));
    }

    [HttpGet("maintenance")]
    [ProducesResponseType(typeof(PagedResult<TenantPortalMaintenanceDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<TenantPortalMaintenanceDto>>> GetMaintenance(
        [FromQuery] PagedQuery paging,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        return Ok(await _service.GetMaintenanceAsync(userId, paging, cancellationToken));
    }

    [HttpPost("maintenance")]
    [ProducesResponseType(typeof(TenantPortalMaintenanceDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<TenantPortalMaintenanceDto>> CreateMaintenance(
        TenantMaintenanceCreateDto dto,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var validation = await _maintenanceValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var created = await _service.CreateMaintenanceAsync(userId, dto, actor, cancellationToken);

        return Created($"/api/tenant-portal/maintenance/{created.Id}", created);
    }

    [HttpGet("agreements")]
    [ProducesResponseType(typeof(PagedResult<LeaseAgreementReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<LeaseAgreementReadDto>>> GetAgreements(
        [FromQuery] PagedQuery paging,
        [FromQuery] string? status,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        return Ok(await _agreements.GetForTenantAsync(userId, paging, status, cancellationToken));
    }

    [HttpGet("agreements/{id:int}")]
    [ProducesResponseType(typeof(LeaseAgreementReadDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<LeaseAgreementReadDto>> GetAgreement(
        int id,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var agreement = await _agreements.GetForTenantByIdAsync(userId, id, cancellationToken);
        return agreement is null ? NotFound() : Ok(agreement);
    }

    [HttpGet("agreements/{id:int}/pdf")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status304NotModified)]
    public async Task<IActionResult> GetAgreementPdf(
        int id,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var pdf = await _agreements.GetForTenantPdfAsync(userId, id, cancellationToken);
        return pdf is null
            ? NotFound()
            : this.FileWithCaching(pdf.Content, pdf.FileName, pdf.ContentSha256, pdf.IsImmutable);
    }

    [HttpPost("agreements/{id:int}/sign")]
    [ProducesResponseType(typeof(LeaseAgreementReadDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<LeaseAgreementReadDto>> SignAgreement(
        int id,
        TenantSignAgreementDto dto,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var validation = await _signValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var signed = await _agreements.SignByTenantAsync(userId, id, dto, cancellationToken);
        return signed is null ? NotFound() : Ok(signed);
    }

    [HttpGet("maintenance/{id:int}/attachments")]
    [ProducesResponseType(typeof(IReadOnlyList<MaintenanceAttachmentDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<MaintenanceAttachmentDto>>> GetMaintenanceAttachments(
        int id,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        return Ok(await _service.GetMaintenanceAttachmentsAsync(userId, id, cancellationToken));
    }

    [HttpPost("maintenance/{id:int}/attachments")]
    [RequestSizeLimit(8 * 1024 * 1024)]
    [ProducesResponseType(typeof(MaintenanceAttachmentDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<MaintenanceAttachmentDto>> UploadMaintenanceAttachment(
        int id,
        [FromForm] IFormFile file,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        if (file is null || file.Length == 0) return BadRequest("A photo file is required.");

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var created = await _service.UploadMaintenanceAttachmentAsync(
            userId, id, await file.ToMaintenanceAttachmentAsync(cancellationToken), actor, cancellationToken);

        return created is null
            ? NotFound()
            : CreatedAtAction(
                nameof(GetMaintenanceAttachment),
                new { id, attachmentId = created.Id },
                created);
    }

    [HttpGet("maintenance/{id:int}/attachments/{attachmentId:int}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetMaintenanceAttachment(
        int id,
        int attachmentId,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var attachment = await _service.GetMaintenanceAttachmentContentAsync(
            userId, id, attachmentId, cancellationToken);
        return attachment is null
            ? NotFound()
            : File(attachment.Content, attachment.ContentType, attachment.FileName);
    }

    [HttpDelete("maintenance/{id:int}/attachments/{attachmentId:int}")]
    public async Task<IActionResult> DeleteMaintenanceAttachment(
        int id,
        int attachmentId,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var ok = await _service.DeleteMaintenanceAttachmentAsync(
            userId, id, attachmentId, actor, cancellationToken);
        return ok ? NoContent() : NotFound();
    }

    private bool TryGetUserId(out int userId)
    {
        userId = 0;
        var claim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return !string.IsNullOrWhiteSpace(claim) && int.TryParse(claim, out userId);
    }
}
