using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.TenantPortal;

public class TenantPortalPaymentDto
{
    public int Id { get; set; }
    public int LeaseId { get; set; }
    public required string UnitNumber { get; set; }
    public DateTime PaidOnUtc { get; set; }
    public decimal Amount { get; set; }
    public PaymentMethod Method { get; set; }
    public string? Reference { get; set; }
    public string? Notes { get; set; }
}
