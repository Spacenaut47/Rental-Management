using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class PaymentStore : IPaymentStore
{
    private readonly AppDbContext _db;

    public PaymentStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<Payment?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _db.Payments.FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

    public Task<bool> HasPaymentsForLeaseAsync(
        int leaseId,
        CancellationToken cancellationToken = default)
        => _db.Payments.AnyAsync(p => p.LeaseId == leaseId, cancellationToken);

    public Task<decimal> GetTotalPaidAsync(int leaseId, CancellationToken cancellationToken = default)
        => _db.Payments
            .Where(p => p.LeaseId == leaseId)
            .Select(p => p.Amount)
            .SumAsync(cancellationToken);

    public void Add(Payment payment) => _db.Payments.Add(payment);

    public void Remove(Payment payment) => _db.Payments.Remove(payment);
}
