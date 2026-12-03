using backend.Dtos.TenantInvitations;
using FluentValidation;

namespace backend.Validators.TenantInvitations;

public class TenantInvitationCreateValidator : AbstractValidator<TenantInvitationCreateDto>
{
    public TenantInvitationCreateValidator()
    {
        RuleFor(x => x.TenantId).GreaterThan(0);
    }
}
