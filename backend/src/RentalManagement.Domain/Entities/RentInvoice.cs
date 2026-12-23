using RentalManagement.Domain.Enums;

namespace RentalManagement.Domain.Entities;

public class RentInvoice
{
    public int Id { get; set; }
    public required int LeaseId { get; set; }
    public ChargeType Type { get; set; } = ChargeType.Rent;
    public DateOnly BillingPeriodStart { get; set; }
    public DateOnly BillingPeriodEnd { get; set; }
    public DateOnly DueDate { get; set; }
    public decimal Amount { get; set; }
    public InvoiceStatus Status { get; set; } = InvoiceStatus.Open;
    public string? Description { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? VoidedAtUtc { get; set; }
    public Guid ConcurrencyStamp { get; set; } = Guid.NewGuid();

    public Lease? Lease { get; set; }
    public ICollection<PaymentAllocation> Allocations { get; set; } = new List<PaymentAllocation>();
}
