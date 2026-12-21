using RentalManagement.Application.Common;

namespace RentalManagement.Application.Dtos.Documents;

public sealed class LeaseAgreementCreateDto
{
    public required int LeaseId { get; set; }

    public DateTime? StartDateUtc { get; set; }
    public DateTime? EndDateUtc { get; set; }
    public decimal? MonthlyRent { get; set; }
    public decimal? SecurityDeposit { get; set; }
    public int? PaymentDueDay { get; set; }
    public string? TermsText { get; set; }
}

public sealed class LeaseAgreementUpdateDto
{
    public required DateTime StartDateUtc { get; set; }
    public required DateTime EndDateUtc { get; set; }
    public required decimal MonthlyRent { get; set; }
    public required decimal SecurityDeposit { get; set; }
    public required int PaymentDueDay { get; set; }
    public required string TermsText { get; set; }
}

public sealed class LeaseAgreementIssueDto
{
    /// <summary>Manager signer name; defaults to the acting user's name.</summary>
    public string? ManagerSignerName { get; set; }
}

public sealed class TenantSignAgreementDto
{
    public required string SignerName { get; set; }
    public required bool Consent { get; set; }
}

public sealed class LeaseAgreementVoidDto
{
    public required string Reason { get; set; }
}

public sealed class LeaseAgreementRenewDto
{
    public DateTime? StartDateUtc { get; set; }
    public DateTime? EndDateUtc { get; set; }
    public decimal? MonthlyRent { get; set; }
    public decimal? SecurityDeposit { get; set; }
    public int? PaymentDueDay { get; set; }
    public string? TermsText { get; set; }
}

public sealed class LeaseAgreementReadDto
{
    public int Id { get; init; }
    public string Code => EntityCodes.Document(Id);
    public int LeaseId { get; init; }
    public string LeaseCode => EntityCodes.Lease(LeaseId);
    public int TenantId { get; init; }
    public int PropertyId { get; init; }
    public int UnitId { get; init; }

    public string Status { get; init; } = string.Empty;
    public int Version { get; init; }

    public string PropertyName { get; init; } = string.Empty;
    public string UnitNumber { get; init; } = string.Empty;
    public string TenantName { get; init; } = string.Empty;
    public string TenantEmail { get; init; } = string.Empty;

    public DateTime StartDateUtc { get; init; }
    public DateTime EndDateUtc { get; init; }
    public decimal MonthlyRent { get; init; }
    public decimal SecurityDeposit { get; init; }
    public int PaymentDueDay { get; init; }
    public string TermsText { get; init; } = string.Empty;

    public string ContentSha256 { get; init; } = string.Empty;

    public DateTime? IssuedAtUtc { get; init; }
    public DateTime? ExpiresAtUtc { get; init; }
    public string? ManagerSignerName { get; init; }
    public DateTime? ManagerSignedAtUtc { get; init; }
    public string? TenantSignerName { get; init; }
    public DateTime? TenantSignedAtUtc { get; init; }
    public string? TenantConsentText { get; init; }
    public DateTime? TenantConsentAtUtc { get; init; }
    public DateTime? VoidedAtUtc { get; init; }
    public string? VoidReason { get; init; }

    public string CreatedBy { get; init; } = string.Empty;
    public DateTime CreatedAtUtc { get; init; }
    public DateTime? UpdatedAtUtc { get; init; }
}
