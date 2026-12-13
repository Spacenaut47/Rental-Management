using RentalManagement.Application.Dtos.TenantPortal;
using FluentValidation;

namespace RentalManagement.Application.Validators.TenantPortal;

public class TenantPortalProfileUpdateValidator : AbstractValidator<TenantPortalProfileUpdateDto>
{
    public TenantPortalProfileUpdateValidator()
    {
        RuleFor(x => x.Phone).MaximumLength(50);
    }
}
