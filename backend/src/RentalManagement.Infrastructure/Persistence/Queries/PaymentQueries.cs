using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Persistence;

namespace RentalManagement.Infrastructure.Persistence.Queries;

public sealed class PaymentQueries : IPaymentQueries
{
    private readonly AppDbContext _db;

    public PaymentQueries(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public async Task<PagedResult<PaymentReadDto>> GetForLeaseAsync(
        PagedQuery paging,
        int leaseId,
        CancellationToken cancellationToken = default)
    {
        if (!await _db.Leases.AnyAsync(l => l.Id == leaseId, cancellationToken))
            throw new KeyNotFoundException($"Lease {leaseId} does not exist.");

        paging.Normalize();
        var query = _db.Payments
            .AsNoTracking()
            .Where(p => p.LeaseId == leaseId);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            query = query.Where(p =>
                p.Reference != null && p.Reference.Contains(search) ||
                p.Notes != null && p.Notes.Contains(search));
        }

        var total = await query.CountAsync(cancellationToken);
        var descending = paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

        query = paging.SortBy switch
        {
            null => descending
                ? query.OrderByDescending(p => p.PaidOnUtc).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.PaidOnUtc).ThenBy(p => p.Id),
            "amount" => descending
                ? query.OrderByDescending(p => p.Amount).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.Amount).ThenBy(p => p.Id),
            "paidOnUtc" => descending
                ? query.OrderByDescending(p => p.PaidOnUtc).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.PaidOnUtc).ThenBy(p => p.Id),
            "id" => descending
                ? query.OrderByDescending(p => p.Id).ThenByDescending(p => p.Id)
                : query.OrderBy(p => p.Id).ThenBy(p => p.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        var items = await query
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(p => new PaymentReadDto
            {
                Id = p.Id,
                LeaseId = p.LeaseId,
                PropertyId = p.Lease != null && p.Lease.Unit != null ? p.Lease.Unit.PropertyId : null,
                PropertyName = p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.Property != null
                    ? p.Lease.Unit.Property.Name
                    : null,
                UnitNumber = p.Lease != null && p.Lease.Unit != null ? p.Lease.Unit.UnitNumber : null,
                TenantName = p.Lease != null && p.Lease.Tenant != null
                    ? (p.Lease.Tenant.FirstName + " " + p.Lease.Tenant.LastName).Trim()
                    : null,
                TenantEmail = p.Lease != null && p.Lease.Tenant != null ? p.Lease.Tenant.Email : null,
                PaidOnUtc = p.PaidOnUtc,
                Amount = p.Amount,
                Method = p.Method,
                Reference = p.Reference,
                Notes = p.Notes
            })
            .ToListAsync(cancellationToken);

        return new PagedResult<PaymentReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    public Task<PaymentReadDto?> GetByIdAsync(
        int id,
        CancellationToken cancellationToken = default)
        => _db.Payments
            .AsNoTracking()
            .Where(p => p.Id == id)
            .Select(p => new PaymentReadDto
            {
                Id = p.Id,
                LeaseId = p.LeaseId,
                PropertyId = p.Lease != null && p.Lease.Unit != null ? p.Lease.Unit.PropertyId : null,
                PropertyName = p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.Property != null
                    ? p.Lease.Unit.Property.Name
                    : null,
                UnitNumber = p.Lease != null && p.Lease.Unit != null ? p.Lease.Unit.UnitNumber : null,
                TenantName = p.Lease != null && p.Lease.Tenant != null
                    ? (p.Lease.Tenant.FirstName + " " + p.Lease.Tenant.LastName).Trim()
                    : null,
                TenantEmail = p.Lease != null && p.Lease.Tenant != null ? p.Lease.Tenant.Email : null,
                PaidOnUtc = p.PaidOnUtc,
                Amount = p.Amount,
                Method = p.Method,
                Reference = p.Reference,
                Notes = p.Notes
            })
            .FirstOrDefaultAsync(cancellationToken);
}
