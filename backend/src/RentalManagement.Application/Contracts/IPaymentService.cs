using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;

namespace RentalManagement.Application.Contracts;

public interface IPaymentService
{
    Task<PagedResult<PaymentReadDto>> GetForLeaseAsync(
        PagedQuery query,
        int leaseId,
        CancellationToken cancellationToken = default);
    Task<PaymentReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<PaymentReadDto> CreateAsync(PaymentCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<PaymentReadDto?> UpdateAsync(int id, PaymentUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
    Task<decimal> GetTotalPaidAsync(int leaseId, CancellationToken cancellationToken = default);
}
