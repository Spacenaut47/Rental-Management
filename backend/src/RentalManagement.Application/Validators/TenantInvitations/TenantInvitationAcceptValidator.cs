using RentalManagement.Application.Dtos.TenantInvitations;
using FluentValidation;

namespace RentalManagement.Application.Validators.TenantInvitations;

public class TenantInvitationAcceptValidator : AbstractValidator<TenantInvitationAcceptDto>
{
    public TenantInvitationAcceptValidator()
    {
        RuleFor(x => x.Token).NotEmpty();
        RuleFor(x => x.Username).NotEmpty().MinimumLength(3).MaximumLength(50);
        RuleFor(x => x.Password)
            .NotEmpty()
            .MinimumLength(8)
            .Matches("[A-Z]").WithMessage("Password must contain an uppercase letter")
            .Matches("[a-z]").WithMessage("Password must contain a lowercase letter")
            .Matches("[0-9]").WithMessage("Password must contain a digit")
            .Matches("[^a-zA-Z0-9]").WithMessage("Password must contain a special character");
    }
}
