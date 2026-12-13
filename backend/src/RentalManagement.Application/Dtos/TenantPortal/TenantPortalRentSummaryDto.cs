namespace RentalManagement.Application.Dtos.TenantPortal;

public class TenantPortalRentSummaryDto
{
    public int LeaseId { get; set; }
    public required string UnitNumber { get; set; }
    public decimal MonthlyRent { get; set; }
    public DateTime AsOfUtc { get; set; }
    public decimal TotalCharged { get; set; }
    public decimal TotalPaid { get; set; }
    public decimal BalanceDue { get; set; }
    public decimal CreditBalance { get; set; }
    public bool IsComplete { get; set; }
    public string? IncompleteReason { get; set; }
    public IReadOnlyList<TenantPortalRentChargeDto> Charges { get; set; }
        = Array.Empty<TenantPortalRentChargeDto>();
}
