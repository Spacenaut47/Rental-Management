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
        int? propertyId = null,
        int? leaseId = null,
        int? tenantId = null,
        PaymentMethod? method = null,
        DateTime? fromUtc = null,
        DateTime? toUtc = null,
        CancellationToken cancellationToken = default);

    Task<PaymentSummaryDto> GetSummaryAsync(
        int? propertyId = null,
        int? leaseId = null,
        int? tenantId = null,
        PaymentMethod? method = null,
        DateTime? fromUtc = null,
        DateTime? toUtc = null,
        CancellationToken cancellationToken = default);
    Task<PaymentReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<PaymentReadDto> CreateAsync(PaymentCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<PaymentReadDto?> UpdateAsync(int id, PaymentUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
    Task<decimal> GetTotalPaidAsync(int leaseId, CancellationToken cancellationToken = default);
}
