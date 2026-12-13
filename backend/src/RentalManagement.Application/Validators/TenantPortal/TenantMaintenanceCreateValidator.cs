using RentalManagement.Application.Dtos.TenantPortal;
using FluentValidation;

namespace RentalManagement.Application.Validators.TenantPortal;

public class TenantMaintenanceCreateValidator : AbstractValidator<TenantMaintenanceCreateDto>
{
    public TenantMaintenanceCreateValidator()
    {
        RuleFor(x => x.UnitId).GreaterThan(0);
        RuleFor(x => x.Title).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Description).MaximumLength(2000);
    }
}
