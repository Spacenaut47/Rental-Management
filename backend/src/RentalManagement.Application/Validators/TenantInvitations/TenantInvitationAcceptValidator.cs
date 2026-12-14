using RentalManagement.Application.Dtos.TenantInvitations;
using FluentValidation;

namespace RentalManagement.Application.Validators.TenantInvitations;

public class TenantInvitationAcceptValidator : AbstractValidator<TenantInvitationAcceptDto>
{
    public TenantInvitationAcceptValidator()
    {
        RuleFor(x => x.Token).NotEmpty().MaximumLength(500);
        RuleFor(x => x.Username)
            .Cascade(CascadeMode.Stop)
            .NotEmpty()
            .Must(username => username.Trim().Length is >= 3 and <= 50)
            .WithMessage("Username must be between 3 and 50 characters.");
        RuleFor(x => x.Password)
            .NotEmpty()
            .MinimumLength(8)
            .MaximumLength(128)
            .Matches("[A-Z]").WithMessage("Password must contain an uppercase letter")
            .Matches("[a-z]").WithMessage("Password must contain a lowercase letter")
            .Matches("[0-9]").WithMessage("Password must contain a digit")
            .Matches("[^a-zA-Z0-9]").WithMessage("Password must contain a special character");
    }
}
