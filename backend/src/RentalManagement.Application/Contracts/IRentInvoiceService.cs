using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Invoices;

namespace RentalManagement.Application.Contracts;

public interface IRentInvoiceService
{
    Task<PagedResult<RentInvoiceReadDto>> GetPagedAsync(
        PagedQuery paging,
        RentInvoiceFilter? filter = null,
        CancellationToken cancellationToken = default);

    Task<RentInvoiceReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);

    Task<LeaseLedgerBalanceDto> GetLeaseBalanceAsync(
        int leaseId,
        CancellationToken cancellationToken = default);

    Task<RentInvoiceReadDto> CreateAsync(
        RentInvoiceCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default);

    Task<RentInvoiceReadDto?> VoidAsync(
        int id,
        RentInvoiceVoidDto? dto,
        string actor,
        CancellationToken cancellationToken = default);
}
