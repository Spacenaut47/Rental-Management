using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Persistence;

public interface IPaymentStore
{
    Task<Payment?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<bool> HasPaymentsForLeaseAsync(int leaseId, CancellationToken cancellationToken = default);
    Task<decimal> GetTotalPaidAsync(int leaseId, CancellationToken cancellationToken = default);
    void Add(Payment payment);
    void Remove(Payment payment);
}

public interface IPaymentQueries
{
    Task<PagedResult<PaymentReadDto>> GetForLeaseAsync(
        PagedQuery paging,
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
}
