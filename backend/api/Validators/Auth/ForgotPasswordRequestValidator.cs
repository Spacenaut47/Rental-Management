using backend.Dtos.Auth;
using FluentValidation;

namespace backend.Validators.Auth;

public class ForgotPasswordRequestValidator : AbstractValidator<ForgotPasswordRequest>
{
    public ForgotPasswordRequestValidator()
    {
        RuleFor(x => x.EmailOrUsername).NotEmpty().MaximumLength(200);
    }
}
