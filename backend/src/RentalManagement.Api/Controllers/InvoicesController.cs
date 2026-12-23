using System.Security.Claims;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RentalManagement.Api.Security;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Invoices;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = Policies.StaffAndUp)]
public class InvoicesController : ControllerBase
{
    private readonly IRentInvoiceService _service;
    private readonly IValidator<RentInvoiceCreateDto> _createValidator;

    public InvoicesController(
        IRentInvoiceService service,
        IValidator<RentInvoiceCreateDto> createValidator)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _createValidator = createValidator ?? throw new ArgumentNullException(nameof(createValidator));
    }

    [HttpGet]
    public async Task<ActionResult<PagedResult<RentInvoiceReadDto>>> GetAll(
        [FromQuery] PagedQuery paging,
        [FromQuery] int? leaseId = null,
        [FromQuery] int? propertyId = null,
        [FromQuery] int? tenantId = null,
        [FromQuery] InvoiceStatus? status = null,
        [FromQuery] ChargeType? type = null,
        [FromQuery] bool? overdueOnly = null,
        [FromQuery] bool? openOnly = null,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetPagedAsync(
            paging,
            new RentInvoiceFilter(leaseId, propertyId, tenantId, status, type, overdueOnly, openOnly),
            cancellationToken));

    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(RentInvoiceReadDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<RentInvoiceReadDto>> GetById(int id, CancellationToken cancellationToken = default)
    {
        var invoice = await _service.GetByIdAsync(id, cancellationToken);
        return invoice is null ? NotFound() : Ok(invoice);
    }

    [HttpGet("lease/{leaseId:int}/balance")]
    public async Task<ActionResult<LeaseLedgerBalanceDto>> GetLeaseBalance(
        int leaseId,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetLeaseBalanceAsync(leaseId, cancellationToken));

    [HttpPost]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<RentInvoiceReadDto>> Create(
        RentInvoiceCreateDto dto,
        CancellationToken cancellationToken = default)
    {
        var result = await _createValidator.ValidateAsync(dto, cancellationToken);
        if (!result.IsValid) return BadRequest(result.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var created = await _service.CreateAsync(dto, actor, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPost("{id:int}/void")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<RentInvoiceReadDto>> Void(
        int id,
        [FromBody] RentInvoiceVoidDto? dto = null,
        CancellationToken cancellationToken = default)
    {
        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var updated = await _service.VoidAsync(id, dto, actor, cancellationToken);
        return updated is null ? NotFound() : Ok(updated);
    }
}
