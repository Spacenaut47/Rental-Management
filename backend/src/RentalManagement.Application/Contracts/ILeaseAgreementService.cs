using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Documents;

namespace RentalManagement.Application.Contracts;

public sealed record AgreementPdfResult(
    byte[] Content,
    string FileName,
    string ContentSha256,
    bool IsImmutable);

public interface ILeaseAgreementService
{
    // Staff surface (authorization enforced by controllers/policies).
    Task<PagedResult<LeaseAgreementReadDto>> GetAllAsync(
        PagedQuery paging,
        string? status,
        int? propertyId,
        int? tenantId,
        int? leaseId,
        CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto?> GetByIdAsync(int id, CancellationToken cancellationToken = default);

    Task<AgreementPdfResult?> GetPdfAsync(int id, CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto> CreateAsync(
        LeaseAgreementCreateDto dto,
        string actor,
        CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto?> UpdateDraftAsync(
        int id,
        LeaseAgreementUpdateDto dto,
        string actor,
        CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto?> IssueAsync(
        int id,
        LeaseAgreementIssueDto dto,
        string actor,
        CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto?> VoidAsync(
        int id,
        LeaseAgreementVoidDto dto,
        string actor,
        CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto?> RenewAsync(
        int sourceAgreementId,
        LeaseAgreementRenewDto dto,
        string actor,
        CancellationToken cancellationToken = default);

    // Tenant surface (ownership resolved from the authenticated account).
    Task<PagedResult<LeaseAgreementReadDto>> GetForTenantAsync(
        int userId,
        PagedQuery paging,
        string? status,
        CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto?> GetForTenantByIdAsync(
        int userId,
        int id,
        CancellationToken cancellationToken = default);

    Task<AgreementPdfResult?> GetForTenantPdfAsync(
        int userId,
        int id,
        CancellationToken cancellationToken = default);

    Task<LeaseAgreementReadDto?> SignByTenantAsync(
        int userId,
        int id,
        TenantSignAgreementDto dto,
        CancellationToken cancellationToken = default);
}
