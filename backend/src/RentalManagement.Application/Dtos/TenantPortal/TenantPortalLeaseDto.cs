using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.TenantPortal;

public class TenantPortalLeaseDto
{
    public int Id { get; set; }
    public int UnitId { get; set; }
    public required string UnitNumber { get; set; }
    public int PropertyId { get; set; }
    public required string PropertyName { get; set; }
    public DateTime StartDateUtc { get; set; }
    public DateTime EndDateUtc { get; set; }
    public decimal MonthlyRent { get; set; }
    public decimal SecurityDeposit { get; set; }
    public bool IsActive { get; set; }
    public LeaseTenantRole Role { get; set; } = LeaseTenantRole.Primary;
    public IReadOnlyList<LeaseTenantDto> Tenants { get; set; } = [];
}
