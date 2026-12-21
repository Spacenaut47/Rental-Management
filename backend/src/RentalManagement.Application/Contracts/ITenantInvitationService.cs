using RentalManagement.Application.Dtos.Auth;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.TenantInvitations;

namespace RentalManagement.Application.Contracts;

public interface ITenantInvitationService
{
    Task<PagedResult<TenantInvitationReadDto>> GetAllAsync(
        PagedQuery paging,
        int? tenantId = null,
        CancellationToken cancellationToken = default);

    Task<TenantInvitationCreatedDto> CreateAsync(
        int tenantId,
        string actor,
        CancellationToken cancellationToken = default);

    Task<TenantInvitationCreatedDto?> ResendAsync(
        int invitationId,
        string actor,
        CancellationToken cancellationToken = default);

    Task<bool> RevokeAsync(
        int invitationId,
        string actor,
        CancellationToken cancellationToken = default);

    Task<TenantInvitationValidationDto?> ValidateAsync(
        string token,
        CancellationToken cancellationToken = default);

    Task<AuthSessionResult> AcceptAsync(
        TenantInvitationAcceptDto dto,
        CancellationToken cancellationToken = default);
}
