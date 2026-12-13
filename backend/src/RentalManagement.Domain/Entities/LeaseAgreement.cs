using RentalManagement.Domain.Enums;

namespace RentalManagement.Domain.Entities;

/// <summary>
/// A generated lease agreement document. Snapshot fields capture the terms at
/// generation time so the document stays stable even if the underlying lease,
/// property, or tenant records later change. The PDF bytes in
/// <see cref="Content"/> are replaced only by lifecycle transitions
/// (generate/edit in Draft, issue, tenant signing); once Signed, the content
/// and its hash are immutable.
/// </summary>
public class LeaseAgreement
{
    public int Id { get; set; }

    public required int LeaseId { get; set; }
    public required int TenantId { get; set; }
    public required int PropertyId { get; set; }
    public required int UnitId { get; set; }

    public LeaseAgreementStatus Status { get; set; } = LeaseAgreementStatus.Draft;

    /// <summary>Version within this lease's agreement lineage (1-based).</summary>
    public int Version { get; set; } = 1;

    // --- Snapshot of the parties/property at generation time ---
    public required string PropertyName { get; set; }
    public required string PropertyAddressLine1 { get; set; }
    public string? PropertyAddressLine2 { get; set; }
    public required string City { get; set; }
    public required string State { get; set; }
    public required string Zip { get; set; }
    public required string Country { get; set; }
    public required string UnitNumber { get; set; }
    public required string TenantName { get; set; }
    public required string TenantEmail { get; set; }

    // --- Snapshot of the commercial terms ---
    public DateTime StartDateUtc { get; set; }
    public DateTime EndDateUtc { get; set; }
    public decimal MonthlyRent { get; set; }
    public decimal SecurityDeposit { get; set; }
    public int PaymentDueDay { get; set; } = 1;
    public required string TermsText { get; set; }

    // --- Generated document ---
    public byte[] Content { get; set; } = [];
    public required string ContentSha256 { get; set; }

    // --- Lifecycle / signatures ---
    public DateTime? IssuedAtUtc { get; set; }
    public DateTime? ExpiresAtUtc { get; set; }
    public string? ManagerSignerName { get; set; }
    public DateTime? ManagerSignedAtUtc { get; set; }
    public string? TenantSignerName { get; set; }
    public DateTime? TenantSignedAtUtc { get; set; }
    public string? TenantConsentText { get; set; }
    public DateTime? TenantConsentAtUtc { get; set; }
    public DateTime? VoidedAtUtc { get; set; }
    public string? VoidReason { get; set; }

    public required string CreatedBy { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAtUtc { get; set; }

    public Lease? Lease { get; set; }
    public Tenant? Tenant { get; set; }
    public Property? Property { get; set; }
    public Unit? Unit { get; set; }
}
