using System.Security.Claims;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Documents;
using RentalManagement.Api.Extensions;
using RentalManagement.Api.Security;
using RentalManagement.Application.Contracts;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/documents")]
[Authorize(Policy = Policies.StaffAndUp)]
public class DocumentsController : ControllerBase
{
    private readonly ILeaseAgreementService _service;
    private readonly IValidator<LeaseAgreementCreateDto> _createValidator;
    private readonly IValidator<LeaseAgreementUpdateDto> _updateValidator;
    private readonly IValidator<LeaseAgreementVoidDto> _voidValidator;
    private readonly IValidator<LeaseAgreementRenewDto> _renewValidator;
    private readonly IValidator<LeaseAgreementIssueDto> _issueValidator;

    public DocumentsController(
        ILeaseAgreementService service,
        IValidator<LeaseAgreementCreateDto> createValidator,
        IValidator<LeaseAgreementUpdateDto> updateValidator,
        IValidator<LeaseAgreementVoidDto> voidValidator,
        IValidator<LeaseAgreementRenewDto> renewValidator,
        IValidator<LeaseAgreementIssueDto> issueValidator)
    {
        _issueValidator = issueValidator ?? throw new ArgumentNullException(nameof(issueValidator));
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _createValidator = createValidator ?? throw new ArgumentNullException(nameof(createValidator));
        _updateValidator = updateValidator ?? throw new ArgumentNullException(nameof(updateValidator));
        _voidValidator = voidValidator ?? throw new ArgumentNullException(nameof(voidValidator));
        _renewValidator = renewValidator ?? throw new ArgumentNullException(nameof(renewValidator));
    }

    [HttpGet]
    [ProducesResponseType(typeof(PagedResult<LeaseAgreementReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<LeaseAgreementReadDto>>> GetAll(
        [FromQuery] PagedQuery paging,
        [FromQuery] string? status,
        [FromQuery] int? propertyId,
        [FromQuery] int? tenantId,
        [FromQuery] int? leaseId,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetAllAsync(paging, status, propertyId, tenantId, leaseId, cancellationToken));

    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(LeaseAgreementReadDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<LeaseAgreementReadDto>> GetById(
        int id,
        CancellationToken cancellationToken = default)
    {
        var agreement = await _service.GetByIdAsync(id, cancellationToken);
        return agreement is null ? NotFound() : Ok(agreement);
    }

    [HttpGet("{id:int}/pdf")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status304NotModified)]
    public async Task<IActionResult> GetPdf(int id, CancellationToken cancellationToken = default)
    {
        var pdf = await _service.GetPdfAsync(id, cancellationToken);
        return pdf is null
            ? NotFound()
            : this.FileWithCaching(pdf.Content, pdf.FileName, pdf.ContentSha256, pdf.IsImmutable);
    }

    [HttpPost]
    [Authorize(Policy = Policies.ManagerAndUp)]
    [ProducesResponseType(typeof(LeaseAgreementReadDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<LeaseAgreementReadDto>> Create(
        LeaseAgreementCreateDto dto,
        CancellationToken cancellationToken = default)
    {
        var validation = await _createValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var created = await _service.CreateAsync(dto, actor, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    [ProducesResponseType(typeof(LeaseAgreementReadDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<LeaseAgreementReadDto>> UpdateDraft(
        int id,
        LeaseAgreementUpdateDto dto,
        CancellationToken cancellationToken = default)
    {
        var validation = await _updateValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var updated = await _service.UpdateDraftAsync(id, dto, actor, cancellationToken);
        return updated is null ? NotFound() : Ok(updated);
    }

    [HttpPost("{id:int}/issue")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    [ProducesResponseType(typeof(LeaseAgreementReadDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<LeaseAgreementReadDto>> Issue(
        int id,
        LeaseAgreementIssueDto dto,
        CancellationToken cancellationToken = default)
    {
        var payload = dto ?? new LeaseAgreementIssueDto();
        var validation = await _issueValidator.ValidateAsync(payload, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var issued = await _service.IssueAsync(id, payload, actor, cancellationToken);
        return issued is null ? NotFound() : Ok(issued);
    }

    [HttpPost("{id:int}/void")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    [ProducesResponseType(typeof(LeaseAgreementReadDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<LeaseAgreementReadDto>> Void(
        int id,
        LeaseAgreementVoidDto dto,
        CancellationToken cancellationToken = default)
    {
        var validation = await _voidValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var voided = await _service.VoidAsync(id, dto, actor, cancellationToken);
        return voided is null ? NotFound() : Ok(voided);
    }

    [HttpPost("{id:int}/renew")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    [ProducesResponseType(typeof(LeaseAgreementReadDto), StatusCodes.Status201Created)]
    public async Task<ActionResult<LeaseAgreementReadDto>> Renew(
        int id,
        LeaseAgreementRenewDto dto,
        CancellationToken cancellationToken = default)
    {
        var validation = await _renewValidator.ValidateAsync(dto, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var renewed = await _service.RenewAsync(id, dto, actor, cancellationToken);
        return renewed is null
            ? NotFound()
            : CreatedAtAction(nameof(GetById), new { id = renewed.Id }, renewed);
    }
}
