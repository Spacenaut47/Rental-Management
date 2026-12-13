namespace RentalManagement.Application.Dtos.TenantPortal;

public class TenantPortalRentChargeDto
{
    public DateTime PeriodStartUtc { get; set; }
    public DateTime DueDateUtc { get; set; }
    public decimal Amount { get; set; }
    public decimal Paid { get; set; }
    public decimal Remaining { get; set; }
}
