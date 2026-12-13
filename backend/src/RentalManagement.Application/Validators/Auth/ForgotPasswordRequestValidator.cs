using RentalManagement.Application.Dtos.Auth;
using FluentValidation;

namespace RentalManagement.Application.Validators.Auth;

public class ForgotPasswordRequestValidator : AbstractValidator<ForgotPasswordRequest>
{
    public ForgotPasswordRequestValidator()
    {
        RuleFor(x => x.EmailOrUsername).NotEmpty().MaximumLength(200);
    }
}
