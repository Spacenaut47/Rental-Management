namespace RentalManagement.Domain.Entities;

public class PaymentAllocation
{
    public int Id { get; set; }
    public required int PaymentId { get; set; }
    public required int RentInvoiceId { get; set; }
    public decimal Amount { get; set; }
    public DateTime AllocatedAtUtc { get; set; } = DateTime.UtcNow;

    public Payment? Payment { get; set; }
    public RentInvoice? RentInvoice { get; set; }
}
