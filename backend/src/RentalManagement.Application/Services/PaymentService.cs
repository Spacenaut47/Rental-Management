using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using AutoMapper;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Services;

public sealed class PaymentService : IPaymentService
{
    private const string CreatePaymentEndpoint = "POST /api/payments";
    private readonly IPaymentStore _store;
    private readonly IPaymentQueries _queries;
    private readonly ILeaseStore _leases;
    private readonly IRentInvoiceStore _invoices;
    private readonly IIdempotencyStore _idempotency;
    private readonly IUnitOfWork _uow;
    private readonly IAuditLogWriter _audit;
    private readonly IMapper _mapper;
    private readonly TimeProvider _timeProvider;

    public PaymentService(
        IPaymentStore store,
        IPaymentQueries queries,
        ILeaseStore leases,
        IRentInvoiceStore invoices,
        IIdempotencyStore idempotency,
        IUnitOfWork uow,
        IAuditLogWriter audit,
        IMapper mapper,
        TimeProvider timeProvider)
    {
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _queries = queries ?? throw new ArgumentNullException(nameof(queries));
        _leases = leases ?? throw new ArgumentNullException(nameof(leases));
        _invoices = invoices ?? throw new ArgumentNullException(nameof(invoices));
        _idempotency = idempotency ?? throw new ArgumentNullException(nameof(idempotency));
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
        PaymentFilter? filter = null,
        CancellationToken cancellationToken = default)
        => _queries.GetPagedAsync(paging, filter, cancellationToken);

    public Task<PaymentSummaryDto> GetSummaryAsync(
        PaymentFilter? filter = null,
        CancellationToken cancellationToken = default)
        => _queries.GetSummaryAsync(filter, cancellationToken);

    public Task<PaymentReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _queries.GetByIdAsync(id, cancellationToken);

    public Task<PaymentReadDto> CreateAsync(
        PaymentCreateDto dto,
        string actor,
        string? idempotencyKey = null,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var trimmedKey = string.IsNullOrWhiteSpace(idempotencyKey) ? null : idempotencyKey.Trim();
            var requestHash = trimmedKey is null ? null : ComputeRequestHash(dto);

            if (trimmedKey is not null)
            {
                var existingRecord = await _idempotency.FindAsync(trimmedKey, actor, CreatePaymentEndpoint, ct);
                if (existingRecord is not null)
                {
                    if (!string.Equals(existingRecord.RequestHash, requestHash, StringComparison.Ordinal))
                        throw new InvalidOperationException("Idempotency-Key has already been used with a different payload.");

                    return JsonSerializer.Deserialize<PaymentReadDto>(existingRecord.ResponseBody)!;
                }
            }

            if (!await _leases.ExistsAsync(dto.LeaseId, ct))
                throw new ArgumentException("Lease does not exist.");

            var now = _timeProvider.GetUtcNow().UtcDateTime;
            var paidOnUtc = dto.PaidOnUtc ?? now;
            if (paidOnUtc > now)
                throw new ArgumentException("Payment date cannot be in the future.");
            if (dto.Amount <= 0)
                throw new ArgumentException("Amount must be positive.");

            if (dto.InvoiceId.HasValue)
            {
                var targetInvoice = await _invoices.GetByIdAsync(dto.InvoiceId.Value, ct);
                if (targetInvoice is null || targetInvoice.LeaseId != dto.LeaseId)
                    throw new ArgumentException("Selected invoice does not exist for this lease.");
                if (targetInvoice.Status == InvoiceStatus.Void || targetInvoice.Status == InvoiceStatus.Paid)
                    throw new InvalidOperationException("Selected invoice is not eligible for allocation.");
            }

            var entity = _mapper.Map<Payment>(dto);
            entity.PaidOnUtc = paidOnUtc;
            entity.PreferredInvoiceId = dto.InvoiceId;
            _store.Add(entity);
            await _uow.SaveChangesAsync(ct);

            await _invoices.ReallocateLeasePaymentsAsync(dto.LeaseId, cancellationToken: ct);
            await _audit.AddAsync(
                actor,
                "Created",
                nameof(Payment),
                entity.Id,
                $"Payment {entity.Amount} for Lease {entity.LeaseId}",
                ct);
            await _uow.SaveChangesAsync(ct);

            var readDto = await _queries.GetByIdAsync(entity.Id, ct) ?? _mapper.Map<PaymentReadDto>(entity);
            if (trimmedKey is not null)
            {
                _idempotency.Add(new IdempotencyRecord
                {
                    Key = trimmedKey,
                    Actor = actor,
                    Endpoint = CreatePaymentEndpoint,
                    RequestHash = requestHash!,
                    StatusCode = 201,
                    ResponseBody = JsonSerializer.Serialize(readDto),
                    CreatedAtUtc = now
                });
                await _uow.SaveChangesAsync(ct);
            }

            return readDto;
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
            await _uow.SaveChangesAsync(ct);

            await _invoices.ReallocateLeasePaymentsAsync(entity.LeaseId, cancellationToken: ct);
            await _audit.AddAsync(
                actor,
                "Updated",
                nameof(Payment),
                id,
                $"Payment {entity.Amount} updated",
                ct);
            await _uow.SaveChangesAsync(ct);

            return await _queries.GetByIdAsync(entity.Id, ct) ?? _mapper.Map<PaymentReadDto>(entity);
        }, cancellationToken);

    public Task<bool> DeleteAsync(
        int id,
        string actor,
        CancellationToken cancellationToken = default)
        => _uow.ExecuteInTransactionAsync(async ct =>
        {
            var entity = await _store.GetByIdAsync(id, ct);
            if (entity is null) return false;

            var leaseId = entity.LeaseId;
            var affectedInvoiceIds = await _invoices.GetAllocatedInvoiceIdsForPaymentAsync(id, ct);
            _store.Remove(entity);
            await _uow.SaveChangesAsync(ct);

            await _invoices.ReallocateLeasePaymentsAsync(leaseId, affectedInvoiceIds, ct);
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

    private static string ComputeRequestHash(PaymentCreateDto dto)
    {
        var canonical = JsonSerializer.Serialize(new
        {
            dto.LeaseId,
            dto.InvoiceId,
            dto.Amount,
            dto.PaidOnUtc,
            dto.Method,
            Reference = dto.Reference ?? string.Empty,
            Notes = dto.Notes ?? string.Empty
        });
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }

    public async Task<decimal> GetTotalPaidAsync(
        int leaseId,
        CancellationToken cancellationToken = default)
    {
        if (!await _leases.ExistsAsync(leaseId, cancellationToken))
            throw new KeyNotFoundException($"Lease {leaseId} does not exist.");

        return await _store.GetTotalPaidAsync(leaseId, cancellationToken);
    }
}
