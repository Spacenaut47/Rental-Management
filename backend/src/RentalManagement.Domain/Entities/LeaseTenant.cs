using RentalManagement.Domain.Enums;

namespace RentalManagement.Domain.Entities;

public class LeaseTenant
{
    public int LeaseId { get; set; }
    public int TenantId { get; set; }
    public LeaseTenantRole Role { get; set; } = LeaseTenantRole.Primary;

    public Lease? Lease { get; set; }
    public Tenant? Tenant { get; set; }
}
