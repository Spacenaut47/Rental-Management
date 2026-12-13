namespace RentalManagement.Application.Dtos.Leases;

public class LeaseReadDto
{
    public int Id { get; set; }
    public int UnitId { get; set; }
    public int TenantId { get; set; }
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
}
