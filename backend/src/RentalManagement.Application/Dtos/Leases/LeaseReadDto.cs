using RentalManagement.Application.Common;

namespace RentalManagement.Application.Dtos.Leases;

public class LeaseReadDto
{
    public int Id { get; set; }
    public string Code => EntityCodes.Lease(Id);
    public int UnitId { get; set; }
    public int TenantId { get; set; }
    public int? PropertyId { get; set; }
    public string? PropertyName { get; set; }
    public string? UnitNumber { get; set; }
    public string? TenantName { get; set; }
    public string? TenantEmail { get; set; }
    public IReadOnlyList<LeaseTenantDto> Tenants { get; set; } = [];
    public DateTime StartDateUtc { get; set; }
    public DateTime EndDateUtc { get; set; }
    public decimal MonthlyRent { get; set; }
    public decimal SecurityDeposit { get; set; }
    public bool IsActive { get; set; }

    /// <summary>
    /// The persisted flag, distinct from <see cref="IsActive"/> which is
    /// computed from the date window (stored && start &lt;= now &lt; end). Toggle
    /// actions must flip this value; using the computed flag would re-send
    /// `true` forever for future/expired leases and never toggle.
    /// </summary>
    public bool StoredIsActive { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public Guid ConcurrencyStamp { get; set; }
}
