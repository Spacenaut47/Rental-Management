using backend.Dtos.Common;
using backend.Dtos.Payments;

namespace backend.Services.Interfaces;

public interface IPaymentService
{
    Task<PagedResult<PaymentReadDto>> GetForLeaseAsync(PagedQuery query, int leaseId);
    Task<PaymentReadDto?> GetByIdAsync(int id);
    Task<PaymentReadDto> CreateAsync(PaymentCreateDto dto, string actor);
    Task<PaymentReadDto?> UpdateAsync(int id, PaymentUpdateDto dto, string actor);
    Task<bool> DeleteAsync(int id, string actor);
    Task<decimal> GetTotalPaidAsync(int leaseId);
}
