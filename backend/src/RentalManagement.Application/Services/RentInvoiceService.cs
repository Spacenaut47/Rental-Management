using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Invoices;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Services;

public sealed class RentInvoiceService : IRentInvoiceService
{
    private readonly IRentInvoiceStore _store;
    private readonly IRentInvoiceQueries _queries;
    private readonly ILeaseStore _leases;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly TimeProvider _timeProvider;

    public RentInvoiceService(
        IRentInvoiceStore store,
        IRentInvoiceQueries queries,
        ILeaseStore leases,
        IUnitOfWork uow,
        IAuditLogWriter audit,
        TimeProvider timeProvider)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _leases = leases ?? throw new ArgumentNullException(nameof(leases));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public Task<PagedResult<RentInvoiceReadDto>> GetPagedAsync(
        PagedQuery paging,
        RentInvoiceFilter? filter = null,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(paging, filter, cancellationToken);

    public Task<RentInvoiceReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _queries.GetByIdAsync(id, cancellationToken);

    public Task<LeaseLedgerBalanceDto> GetLeaseBalanceAsync(
        int leaseId,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInReadTransactionAsync(async ct =>
        {
            if (!await _leases.ExistsAsync(leaseId, ct))
                throw new KeyNotFoundException($"Lease {leaseId} does not exist.");

            return await _queries.GetLeaseBalanceAsync(leaseId, ct);
        }, cancellationToken);

    public Task<RentInvoiceReadDto> CreateAsync(
        RentInvoiceCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        if (dto.BillingPeriodStart >= dto.BillingPeriodEnd)
            throw new ArgumentException("Billing period start must be before end.");
        if (dto.Amount <= 0m)
            throw new ArgumentException("Invoice amount must be positive.");

        return _uow.ExecuteInTransactionAsync(async ct =>
        {
            if (!await _leases.ExistsAsync(dto.LeaseId, ct))
                throw new KeyNotFoundException($"Lease {dto.LeaseId} does not exist.");

            var entity = new RentInvoice
            {
                LeaseId = dto.LeaseId,
                Type = dto.Type,
                BillingPeriodStart = dto.BillingPeriodStart,
                BillingPeriodEnd = dto.BillingPeriodEnd,
                DueDate = dto.DueDate,
                Amount = dto.Amount,
                Status = InvoiceStatus.Open,
                Description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim(),
                CreatedAtUtc = _timeProvider.GetUtcNow().UtcDateTime,
                ConcurrencyStamp = Guid.NewGuid()
            };

            _store.Add(entity);
            await _uow.SaveChangesAsync(ct);

            await _store.ReallocateLeasePaymentsAsync(dto.LeaseId, cancellationToken: ct);
            await _audit.AddAsync(
                actor,
                "Created",
                nameof(RentInvoice),
                entity.Id,
                $"Invoice {entity.Type} {entity.Amount:0.00} for Lease {entity.LeaseId}",
                ct);
            await _uow.SaveChangesAsync(ct);

            return (await _queries.GetByIdAsync(entity.Id, ct))!;
        }, cancellationToken);
    }

    public Task<RentInvoiceReadDto?> VoidAsync(
        int id,
        RentInvoiceVoidDto? dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<RentInvoiceReadDto?>(async ct =>
        {
            var existing = await _store.GetByIdAsync(id, ct);
            if (existing is null) return null;

            if (existing.Status == InvoiceStatus.Void)
                throw new InvalidOperationException("Invoice is already void.");

            if (dto?.ConcurrencyStamp is Guid stamp)
                _uow.SetOriginalConcurrencyStamp(existing, stamp);

            existing.Status = InvoiceStatus.Void;
            existing.VoidedAtUtc = _timeProvider.GetUtcNow().UtcDateTime;
            existing.ConcurrencyStamp = Guid.NewGuid();

            await _uow.SaveChangesAsync(ct);

            await _store.ReallocateLeasePaymentsAsync(existing.LeaseId, cancellationToken: ct);
            await _audit.AddAsync(
                actor,
                "Voided",
                nameof(RentInvoice),
                existing.Id,
                $"Invoice {existing.Id} voided",
                ct);
            await _uow.SaveChangesAsync(ct);

            return await _queries.GetByIdAsync(existing.Id, ct);
        }, cancellationToken);
}
