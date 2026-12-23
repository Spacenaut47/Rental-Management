using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Invoices;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public interface IRentInvoiceStore
{
    Task<RentInvoice?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<RentInvoice>> GetOpenForLeaseAsync(int leaseId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<int>> GetAllocatedInvoiceIdsForPaymentAsync(int paymentId, CancellationToken cancellationToken = default);
    Task ReallocateLeasePaymentsAsync(int leaseId, IReadOnlyCollection<int>? forceRotateInvoiceIds = null, CancellationToken cancellationToken = default);
    void Add(RentInvoice invoice);
}

public interface IRentInvoiceQueries
{
    Task<PagedResult<RentInvoiceReadDto>> GetPagedAsync(
        PagedQuery paging,
        RentInvoiceFilter? filter = null,
        CancellationToken cancellationToken = default);

    Task<RentInvoiceReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);

    Task<LeaseLedgerBalanceDto> GetLeaseBalanceAsync(
        int leaseId,
        CancellationToken cancellationToken = default);
}
