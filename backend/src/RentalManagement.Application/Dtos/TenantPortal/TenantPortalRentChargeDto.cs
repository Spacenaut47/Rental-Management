using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.TenantPortal;

public class TenantPortalRentChargeDto
{
    public int? InvoiceId { get; set; }
    public ChargeType? Type { get; set; }
    public string? Description { get; set; }
    public DateTime PeriodStartUtc { get; set; }
    public DateTime DueDateUtc { get; set; }
    public decimal Amount { get; set; }
    public decimal Paid { get; set; }
    public decimal Remaining { get; set; }
}
