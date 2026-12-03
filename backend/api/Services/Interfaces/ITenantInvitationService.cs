using backend.Dtos.Auth;
using backend.Dtos.Common;
using backend.Dtos.TenantInvitations;

namespace backend.Services.Interfaces;

public interface ITenantInvitationService
{
    Task<PagedResult<TenantInvitationReadDto>> GetAllAsync(PagedQuery paging, int? tenantId = null);
    Task<TenantInvitationCreatedDto> CreateAsync(int tenantId, string actor);
    Task<TenantInvitationCreatedDto?> ResendAsync(int invitationId, string actor);
    Task<bool> RevokeAsync(int invitationId, string actor);
    Task<TenantInvitationValidationDto?> ValidateAsync(string token);
    Task<AuthResponse> AcceptAsync(TenantInvitationAcceptDto dto);
}
