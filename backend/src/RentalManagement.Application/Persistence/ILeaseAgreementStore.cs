using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Documents;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Persistence;

public sealed record AgreementPdf(
    byte[] Content,
    string FileName,
    int TenantId,
    string ContentSha256 = "",
    bool IsImmutable = false);

public interface ILeaseAgreementStore
{
    Task<LeaseAgreement?> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<LeaseAgreement?> GetSnapshotAsync(int id, CancellationToken cancellationToken = default);
    Task<int> GetNextVersionAsync(int leaseId, CancellationToken cancellationToken = default);
    Task<AgreementPdf?> GetPdfAsync(int id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<int>> GetExpiredPendingIdsAsync(
        DateTime asOfUtc,
        CancellationToken cancellationToken = default);
    /// <summary>
    /// Transitions still-pending agreements to Expired and returns the IDs
    /// that actually changed (agreements signed or voided concurrently are
    /// excluded).
    /// </summary>
    Task<IReadOnlyList<int>> MarkExpiredAsync(
        IReadOnlyCollection<int> ids,
        DateTime expiredAtUtc,
        CancellationToken cancellationToken = default);
    void Add(LeaseAgreement agreement);
}

public interface ILeaseAgreementQueries
{
    Task<PagedResult<LeaseAgreementReadDto>> GetPagedAsync(
        PagedQuery paging,
        string? status,
        int? propertyId,
        int? tenantId,
        int? leaseId,
        CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);

    Task<PagedResult<LeaseAgreementReadDto>> GetForTenantAsync(
        int tenantId,
        PagedQuery paging,
        string? status,
        CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto?> GetForTenantByIdAsync(
        int tenantId,
        int id,
        CancellationToken cancellationToken = default);
}
