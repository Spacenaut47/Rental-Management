using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Contracts;

public interface IPaymentService
{
    Task<PagedResult<PaymentReadDto>> GetForLeaseAsync(
        PagedQuery query,
        int leaseId,
        CancellationToken cancellationToken = default);

    Task<PagedResult<PaymentReadDto>> GetPagedAsync(
        PagedQuery paging,
        PaymentFilter? filter = null,
        CancellationToken cancellationToken = default);

    Task<PaymentSummaryDto> GetSummaryAsync(
        PaymentFilter? filter = null,
        CancellationToken cancellationToken = default);
    Task<PaymentReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<PaymentReadDto> CreateAsync(
        PaymentCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default,
        string? idempotencyKey = null);
    Task<PaymentReadDto?> UpdateAsync(int id, PaymentUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
    Task<decimal> GetTotalPaidAsync(int leaseId, CancellationToken cancellationToken = default);
}
