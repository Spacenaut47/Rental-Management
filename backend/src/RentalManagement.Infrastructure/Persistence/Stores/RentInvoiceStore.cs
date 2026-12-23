using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Infrastructure.Persistence.Stores;

public sealed class RentInvoiceStore : IRentInvoiceStore
{
    private readonly AppDbContext _db;

    public RentInvoiceStore(AppDbContext db)
        => _db = db ?? throw new ArgumentNullException(nameof(db));

    public Task<RentInvoice?> GetByIdAsync(int id, CancellationToken cancellationToken = default)
        => _db.RentInvoices
            .Include(ri => ri.Allocations)
            .FirstOrDefaultAsync(ri => ri.Id == id, cancellationToken);

    public async Task<IReadOnlyList<RentInvoice>> GetOpenForLeaseAsync(
        int leaseId,
        CancellationToken cancellationToken = default)
        => await _db.RentInvoices
            .Where(ri => ri.LeaseId == leaseId && ri.Status != InvoiceStatus.Void)
            .OrderBy(ri => ri.DueDate)
            .ThenBy(ri => ri.Id)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<int>> GetAllocatedInvoiceIdsForPaymentAsync(
        int paymentId,
        CancellationToken cancellationToken = default)
        => await _db.PaymentAllocations
            .AsNoTracking()
            .Where(pa => pa.PaymentId == paymentId)
            .Select(pa => pa.RentInvoiceId)
            .Distinct()
            .ToListAsync(cancellationToken);

    public async Task ReallocateLeasePaymentsAsync(
        int leaseId,
        IReadOnlyCollection<int>? forceRotateInvoiceIds = null,
        CancellationToken cancellationToken = default)
    {
        var invoices = await _db.RentInvoices
            .Where(ri => ri.LeaseId == leaseId && ri.Status != InvoiceStatus.Void)
            .OrderBy(ri => ri.DueDate)
            .ThenBy(ri => ri.Id)
            .ToListAsync(cancellationToken);

        var existingAllocations = await _db.PaymentAllocations
            .Where(pa => pa.Payment!.LeaseId == leaseId || pa.RentInvoice!.LeaseId == leaseId)
            .ToListAsync(cancellationToken);

        var previousAllocatedByInvoice = existingAllocations
            .GroupBy(pa => pa.RentInvoiceId)
            .ToDictionary(g => g.Key, g => g.Sum(a => a.Amount));
        var previousStatusByInvoice = invoices.ToDictionary(i => i.Id, i => i.Status);

        if (existingAllocations.Count > 0)
            _db.PaymentAllocations.RemoveRange(existingAllocations);

        if (invoices.Count == 0)
            return;

        var payments = await _db.Payments
            .AsNoTracking()
            .Where(p => p.LeaseId == leaseId && p.Amount > 0)
            .OrderBy(p => p.PaidOnUtc)
            .ThenBy(p => p.Id)
            .Select(p => new { p.Id, p.Amount, p.PaidOnUtc, p.PreferredInvoiceId })
            .ToListAsync(cancellationToken);

        var remainingByPayment = payments.ToDictionary(p => p.Id, p => p.Amount);
        var remainingByInvoice = invoices.ToDictionary(i => i.Id, i => i.Amount);

        // Pass 1: Honor valid explicit invoice preferences before FIFO so earlier
        // unpinned payments cannot displace a later payment's explicit selection.
        foreach (var payment in payments)
        {
            if (payment.PreferredInvoiceId is not int preferredId) continue;
            if (!remainingByInvoice.TryGetValue(preferredId, out var needed) || needed <= 0m) continue;

            var available = remainingByPayment[payment.Id];
            if (available <= 0m) continue;

            var applied = Math.Min(available, needed);
            remainingByPayment[payment.Id] = available - applied;
            remainingByInvoice[preferredId] = needed - applied;

            _db.PaymentAllocations.Add(new PaymentAllocation
            {
                PaymentId = payment.Id,
                RentInvoiceId = preferredId,
                Amount = applied,
                AllocatedAtUtc = payment.PaidOnUtc
            });
        }

        // Pass 2: Allocate remaining unallocated payment balances in FIFO order.
        foreach (var payment in payments)
        {
            var remainingPayment = remainingByPayment[payment.Id];
            if (remainingPayment <= 0m) continue;

            foreach (var invoice in invoices)
            {
                if (remainingPayment <= 0m) break;
                var needed = remainingByInvoice[invoice.Id];
                if (needed <= 0m) continue;

                var applied = Math.Min(remainingPayment, needed);
                remainingByInvoice[invoice.Id] = needed - applied;
                remainingPayment -= applied;

                _db.PaymentAllocations.Add(new PaymentAllocation
                {
                    PaymentId = payment.Id,
                    RentInvoiceId = invoice.Id,
                    Amount = applied,
                    AllocatedAtUtc = payment.PaidOnUtc
                });
            }
        }

        foreach (var invoice in invoices)
        {
            var remaining = remainingByInvoice[invoice.Id];
            var newAllocated = invoice.Amount - remaining;
            var newStatus = remaining <= 0m
                ? InvoiceStatus.Paid
                : remaining < invoice.Amount
                    ? InvoiceStatus.PartiallyPaid
                    : InvoiceStatus.Open;

            var oldAllocated = previousAllocatedByInvoice.GetValueOrDefault(invoice.Id, 0m);
            var oldStatus = previousStatusByInvoice[invoice.Id];
            invoice.Status = newStatus;

            if (newStatus != oldStatus ||
                newAllocated != oldAllocated ||
                (forceRotateInvoiceIds is not null && forceRotateInvoiceIds.Contains(invoice.Id)))
            {
                invoice.ConcurrencyStamp = Guid.NewGuid();
            }
        }
    }

    public void Add(RentInvoice invoice) => _db.RentInvoices.Add(invoice);
}
