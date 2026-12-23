using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.Leases;

public class LeaseTenantDto
{
    public int TenantId { get; set; }
    public string? TenantName { get; set; }
    public string? TenantEmail { get; set; }
    public LeaseTenantRole Role { get; set; } = LeaseTenantRole.Primary;
}

public class LeaseTenantInputDto
{
    public int TenantId { get; set; }
    public LeaseTenantRole Role { get; set; } = LeaseTenantRole.Primary;
}
