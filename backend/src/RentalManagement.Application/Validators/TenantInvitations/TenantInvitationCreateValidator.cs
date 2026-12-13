using RentalManagement.Application.Dtos.TenantInvitations;
using FluentValidation;

namespace RentalManagement.Application.Validators.TenantInvitations;

public class TenantInvitationCreateValidator : AbstractValidator<TenantInvitationCreateDto>
{
    public TenantInvitationCreateValidator()
    {
        RuleFor(x => x.TenantId).GreaterThan(0);
    }
}
