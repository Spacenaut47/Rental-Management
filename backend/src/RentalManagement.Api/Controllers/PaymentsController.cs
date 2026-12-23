using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Domain.Enums;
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
public class PaymentsController : ControllerBase
{
    private readonly IPaymentService _service;
    private readonly IValidator<PaymentCreateDto> _createValidator;
    private readonly IValidator<PaymentUpdateDto> _updateValidator;

    public PaymentsController(
        IPaymentService service,
        IValidator<PaymentCreateDto> createValidator,
        IValidator<PaymentUpdateDto> updateValidator)
    {
        _service = service ?? throw new ArgumentNullException(nameof(service));
        _createValidator = createValidator ?? throw new ArgumentNullException(nameof(createValidator));
        _updateValidator = updateValidator ?? throw new ArgumentNullException(nameof(updateValidator));
    }

    [HttpGet]
    public async Task<ActionResult<PagedResult<PaymentReadDto>>> GetAll(
        [FromQuery] PagedQuery paging,
        [FromQuery] int? propertyId = null,
        [FromQuery] int? leaseId = null,
        [FromQuery] int? tenantId = null,
        [FromQuery] PaymentMethod? method = null,
        [FromQuery] DateTime? fromUtc = null,
        [FromQuery] DateTime? toUtc = null,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetPagedAsync(
            paging,
            new PaymentFilter(propertyId, leaseId, tenantId, method, fromUtc, toUtc),
            cancellationToken));

    [HttpGet("summary")]
    public async Task<ActionResult<PaymentSummaryDto>> GetSummary(
        [FromQuery] int? propertyId = null,
        [FromQuery] int? leaseId = null,
        [FromQuery] int? tenantId = null,
        [FromQuery] PaymentMethod? method = null,
        [FromQuery] DateTime? fromUtc = null,
        [FromQuery] DateTime? toUtc = null,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetSummaryAsync(
            new PaymentFilter(propertyId, leaseId, tenantId, method, fromUtc, toUtc),
            cancellationToken));

    [HttpGet("lease/{leaseId:int}")]
    [ProducesResponseType(typeof(PagedResult<PaymentReadDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<PaymentReadDto>>> GetForLease(
        [FromQuery] PagedQuery paging,
        int leaseId,
        CancellationToken cancellationToken = default)
        => Ok(await _service.GetForLeaseAsync(paging, leaseId, cancellationToken));

    [HttpGet("lease/{leaseId:int}/total")]
    public async Task<ActionResult<decimal>> GetTotalPaid(int leaseId, CancellationToken cancellationToken = default)
        => Ok(await _service.GetTotalPaidAsync(leaseId, cancellationToken));

    [HttpGet("{id:int}")]
    [ProducesResponseType(typeof(PaymentReadDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<PaymentReadDto>> GetById(int id, CancellationToken cancellationToken = default)
    {
        var payment = await _service.GetByIdAsync(id, cancellationToken);
        return payment is null ? NotFound() : Ok(payment);
    }

    [HttpPost]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<PaymentReadDto>> Create(
        PaymentCreateDto dto,
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _createValidator.ValidateAsync(dto, cancellationToken);
        if (!result.IsValid) return BadRequest(result.Errors);

        var actor = User.FindFirstValue(ClaimTypes.Name) ?? "unknown";
        var created = await _service.CreateAsync(dto, actor, cancellationToken, idempotencyKey);
        return CreatedAtAction(nameof(GetForLease), new { leaseId = created.LeaseId }, created);
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.ManagerAndUp)]
    public async Task<ActionResult<PaymentReadDto>> Update(
        int id,
        PaymentUpdateDto dto,
        CancellationToken cancellationToken = default)
    {
        var result = await _updateValidator.ValidateAsync(dto, cancellationToken);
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
