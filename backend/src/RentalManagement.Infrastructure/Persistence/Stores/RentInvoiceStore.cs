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

    public async Task ReallocateLeasePaymentsAsync(
        int leaseId,
        int? preferredInvoiceId = null,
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

        if (existingAllocations.Count > 0)
            _db.PaymentAllocations.RemoveRange(existingAllocations);

        if (invoices.Count == 0)
            return;

        var orderedInvoices = preferredInvoiceId.HasValue
            ? invoices
                .OrderByDescending(i => i.Id == preferredInvoiceId.Value)
                .ThenBy(i => i.DueDate)
                .ThenBy(i => i.Id)
                .ToList()
            : invoices;

        var payments = await _db.Payments
            .AsNoTracking()
            .Where(p => p.LeaseId == leaseId && p.Amount > 0)
            .OrderBy(p => p.PaidOnUtc)
            .ThenBy(p => p.Id)
            .Select(p => new { p.Id, p.Amount, p.PaidOnUtc })
            .ToListAsync(cancellationToken);

        var remainingByInvoice = orderedInvoices.ToDictionary(i => i.Id, i => i.Amount);

        foreach (var payment in payments)
        {
            var remainingPayment = payment.Amount;
            foreach (var invoice in orderedInvoices)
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

        foreach (var invoice in orderedInvoices)
        {
            var remaining = remainingByInvoice[invoice.Id];
            invoice.Status = remaining <= 0m
                ? InvoiceStatus.Paid
                : remaining < invoice.Amount
                    ? InvoiceStatus.PartiallyPaid
                    : InvoiceStatus.Open;
        }
    }

    public void Add(RentInvoice invoice) => _db.RentInvoices.Add(invoice);
}
