using backend.Dtos.Common;
using backend.Dtos.Payments;

namespace backend.Services.Interfaces;

public interface IPaymentService
{
    Task<PagedResult<PaymentReadDto>> GetForLeaseAsync(
        PagedQuery query,
        int leaseId,
        CancellationToken cancellationToken = default, int? knownTotal = null);
    Task<PaymentReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<PaymentReadDto> CreateAsync(PaymentCreateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<PaymentReadDto?> UpdateAsync(int id, PaymentUpdateDto dto, string actor, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default);
    Task<decimal> GetTotalPaidAsync(int leaseId, CancellationToken cancellationToken = default);
}
