using backend.Dtos.TenantPortal;
using FluentValidation;

namespace backend.Validators.TenantPortal;

public class TenantPortalProfileUpdateValidator : AbstractValidator<TenantPortalProfileUpdateDto>
{
    public TenantPortalProfileUpdateValidator()
    {
        RuleFor(x => x.Phone).MaximumLength(50);
    }
}
