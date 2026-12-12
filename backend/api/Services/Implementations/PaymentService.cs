using System.Linq.Expressions;
using AutoMapper;
using AutoMapper.QueryableExtensions;
using backend.Domain.Entities;
using backend.Dtos.Common;
using backend.Dtos.Payments;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class PaymentService : IPaymentService
{
    private static readonly Dictionary<string, Expression<Func<Payment, object>>> SortMap = new()
    {
        ["amount"] = p => p.Amount,
        ["paidOnUtc"] = p => p.PaidOnUtc,
        ["id"] = p => p.Id
    };

    private readonly IUnitOfWork _uow;
    private readonly IMapper _mapper;
    private readonly IAuditLogService _audit;

    public PaymentService(IUnitOfWork uow, IMapper mapper, IAuditLogService audit)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _mapper = mapper ?? throw new ArgumentNullException(nameof(mapper));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
    }

    public async Task<PagedResult<PaymentReadDto>> GetForLeaseAsync(
        PagedQuery paging,
        int leaseId,
        CancellationToken cancellationToken = default, int? knownTotal = null)
    {
        await EnsureLeaseExistsAsync(leaseId, cancellationToken);
        paging.Normalize();

        var query = _uow.GetRepository<Payment>().Query()
            .AsNoTracking()
            .Where(p => p.LeaseId == leaseId);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(p =>
                p.Reference != null && p.Reference.Contains(search) ||
                p.Notes != null && p.Notes.Contains(search));
        }

        return await query.ToPagedResultAsync<Payment, PaymentReadDto>(
            paging,
            _mapper.ConfigurationProvider,
            SortMap,
            p => p.PaidOnUtc,
            p => p.Id,
            cancellationToken: cancellationToken,
            knownTotal: knownTotal);
    }

    public async Task<PaymentReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        return await _uow.GetRepository<Payment>().Query()
            .AsNoTracking()
            .Where(p => p.Id == id)
            .ProjectTo<PaymentReadDto>(_mapper.ConfigurationProvider)
            .FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<PaymentReadDto> CreateAsync(
        PaymentCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var lease = await _uow.GetRepository<Lease>().Query()
            .FirstOrDefaultAsync(l => l.Id == dto.LeaseId, cancellationToken);
        if (lease is null) throw new ArgumentException("Lease does not exist.");

        var now = DateTime.UtcNow;
        var paidOnUtc = dto.PaidOnUtc ?? now;
        if (paidOnUtc > now) throw new ArgumentException("Payment date cannot be in the future.");
        if (dto.Amount <= 0) throw new ArgumentException("Amount must be positive.");

        var entity = _mapper.Map<Payment>(dto);
        entity.PaidOnUtc = paidOnUtc;
        await _uow.GetRepository<Payment>().AddAsync(entity, cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);
        await _audit.WriteAsync(
            actor,
            "Created",
            nameof(Payment),
            entity.Id,
            $"Payment {entity.Amount} for Lease {entity.LeaseId}",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<PaymentReadDto>(entity);
    }

    public async Task<PaymentReadDto?> UpdateAsync(
        int id,
        PaymentUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var repo = _uow.GetRepository<Payment>();
        var entity = await repo.GetByIdAsync(id, cancellationToken);
        if (entity is null) return null;
        if (dto.Amount <= 0) throw new ArgumentException("Amount must be positive.");

        _mapper.Map(dto, entity);
        repo.Update(entity);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Updated",
            nameof(Payment),
            id,
            $"Payment {entity.Amount} updated",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return _mapper.Map<PaymentReadDto>(entity);
    }

    public async Task<bool> DeleteAsync(int id, string actor, CancellationToken cancellationToken = default)
    {
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        var repo = _uow.GetRepository<Payment>();
        var entity = await repo.GetByIdAsync(id, cancellationToken);
        if (entity is null) return false;

        repo.Remove(entity);
        await _uow.SaveChangesWithAuditAsync(
            _audit,
            actor,
            "Deleted",
            nameof(Payment),
            id,
            $"Payment {id} deleted",
            cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return true;
    }

    public async Task<decimal> GetTotalPaidAsync(int leaseId, CancellationToken cancellationToken = default)
    {
        await EnsureLeaseExistsAsync(leaseId, cancellationToken);

        return await _uow.GetRepository<Payment>().Query()
            .Where(p => p.LeaseId == leaseId)
            .Select(p => p.Amount)
            .SumAsync(cancellationToken);
    }

    private async Task EnsureLeaseExistsAsync(int leaseId, CancellationToken cancellationToken)
    {
        var exists = await _uow.GetRepository<Lease>().Query().AnyAsync(l => l.Id == leaseId, cancellationToken);
        if (!exists) throw new KeyNotFoundException($"Lease {leaseId} does not exist.");
    }
}
