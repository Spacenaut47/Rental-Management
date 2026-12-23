namespace RentalManagement.Domain.Entities;

public class Lease
{
    public int Id { get; set; }
    public required int UnitId { get; set; }
    public DateTime StartDateUtc { get; set; }
    public DateTime EndDateUtc { get; set; }
    public decimal MonthlyRent { get; set; }
    public decimal SecurityDeposit { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime? TerminatedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; set; }
    public Guid ConcurrencyStamp { get; set; } = Guid.NewGuid();

    public Unit? Unit { get; set; }
    public ICollection<LeaseTenant> LeaseTenants { get; set; } = new List<LeaseTenant>();
    public ICollection<RentInvoice> Invoices { get; set; } = new List<RentInvoice>();
}
