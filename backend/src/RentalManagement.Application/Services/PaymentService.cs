using AutoMapper;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Services;

public sealed class PaymentService : IPaymentService
{
    private readonly IPaymentStore _store;
    private readonly IPaymentQueries _queries;
    private readonly ILeaseStore _leases;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly IMapper _mapper;
    private readonly TimeProvider _timeProvider;

    public PaymentService(
        IPaymentStore store,
        IPaymentQueries queries,
        ILeaseStore leases,
        IUnitOfWork uow,
        IAuditLogWriter audit,
        IMapper mapper,
        TimeProvider timeProvider)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _leases = leases ?? throw new ArgumentNullException(nameof(leases));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public Task<PagedResult<PaymentReadDto>> GetForLeaseAsync(
        PagedQuery query,
        int leaseId,
        CancellationToken cancellationToken = default)
        => _queries.GetForLeaseAsync(query, leaseId, cancellationToken);

    public Task<PagedResult<PaymentReadDto>> GetPagedAsync(
        PagedQuery paging,
        int? propertyId = null,
        int? leaseId = null,
        int? tenantId = null,
        Domain.Enums.PaymentMethod? method = null,
        DateTime? fromUtc = null,
        DateTime? toUtc = null,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(paging, propertyId, leaseId, tenantId, method, fromUtc, toUtc, cancellationToken);

    public Task<PaymentSummaryDto> GetSummaryAsync(
        int? propertyId = null,
        int? leaseId = null,
        int? tenantId = null,
        Domain.Enums.PaymentMethod? method = null,
        DateTime? fromUtc = null,
        DateTime? toUtc = null,
        CancellationToken cancellationToken = default)
        => _queries.GetSummaryAsync(propertyId, leaseId, tenantId, method, fromUtc, toUtc, cancellationToken);

    public Task<PaymentReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _queries.GetByIdAsync(id, cancellationToken);

    public Task<PaymentReadDto> CreateAsync(
        PaymentCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            if (!await _leases.ExistsAsync(dto.LeaseId, ct))
                throw new ArgumentException("Lease does not exist.");

            var now = _timeProvider.GetUtcNow().UtcDateTime;
            var paidOnUtc = dto.PaidOnUtc ?? now;
            if (paidOnUtc > now)
                throw new ArgumentException("Payment date cannot be in the future.");
            if (dto.Amount <= 0)
                throw new ArgumentException("Amount must be positive.");

            var entity = _mapper.Map<Payment>(dto);
            entity.PaidOnUtc = paidOnUtc;
            _store.Add(entity);
            await _uow.SaveChangesAsync(ct);

            await _audit.AddAsync(
                actor,
                "Created",
                nameof(Payment),
                entity.Id,
                $"Payment {entity.Amount} for Lease {entity.LeaseId}",
                ct);
            await _uow.SaveChangesAsync(ct);

            return _mapper.Map<PaymentReadDto>(entity);
        }, cancellationToken);

    public Task<PaymentReadDto?> UpdateAsync(
        int id,
        PaymentUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync<PaymentReadDto?>(async ct =>
        {
            var entity = await _store.GetByIdAsync(id, ct);
            if (entity is null) return null;
            if (dto.Amount <= 0)
                throw new ArgumentException("Amount must be positive.");

            _mapper.Map(dto, entity);

            await _audit.AddAsync(
                actor,
                "Updated",
                nameof(Payment),
                id,
                $"Payment {entity.Amount} updated",
                ct);
            await _uow.SaveChangesAsync(ct);

            return _mapper.Map<PaymentReadDto>(entity);
        }, cancellationToken);

    public Task<bool> DeleteAsync(
        int id,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var entity = await _store.GetByIdAsync(id, ct);
            if (entity is null) return false;

            _store.Remove(entity);
            await _audit.AddAsync(
                actor,
                "Deleted",
                nameof(Payment),
                id,
                $"Payment {id} deleted",
                ct);
            await _uow.SaveChangesAsync(ct);

            return true;
        }, cancellationToken);

    public async Task<decimal> GetTotalPaidAsync(
        int leaseId,
        CancellationToken cancellationToken = default)
    {
        if (!await _leases.ExistsAsync(leaseId, cancellationToken))
            throw new KeyNotFoundException($"Lease {leaseId} does not exist.");

        return await _store.GetTotalPaidAsync(leaseId, cancellationToken);
    }
}
