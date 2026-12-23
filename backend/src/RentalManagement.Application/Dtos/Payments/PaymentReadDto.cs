using RentalManagement.Application.Common;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.Payments;

public class PaymentReadDto
{
    public int Id { get; set; }
    public string Code => EntityCodes.Payment(Id);
    public int LeaseId { get; set; }
    public string LeaseCode => EntityCodes.Lease(LeaseId);
    public int? PropertyId { get; set; }
    public string? PropertyName { get; set; }
    public string? UnitNumber { get; set; }
    public string? TenantName { get; set; }
    public string? TenantEmail { get; set; }
    public DateTime PaidOnUtc { get; set; }
    public decimal Amount { get; set; }
    public decimal AllocatedAmount { get; set; }
    public decimal UnallocatedAmount { get; set; }
    public PaymentMethod Method { get; set; }
    public string? Reference { get; set; }
    public string? Notes { get; set; }
}
