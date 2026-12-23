using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Domain.Enums;
using FluentValidation;

namespace RentalManagement.Application.Validators.Leases;

public class LeaseCreateUpdateValidator : AbstractValidator<LeaseCreateDto>
{
    public LeaseCreateUpdateValidator()
    {
        RuleFor(x => x.UnitId).GreaterThan(0);
        RuleFor(x => x)
            .Must(x => x.TenantId > 0 || (x.Tenants is { Count: > 0 } && x.Tenants.All(t => t is not null && t.TenantId > 0)))
            .WithMessage("At least one valid tenant is required.");
        RuleFor(x => x.Tenants)
            .Must(tenants => tenants is null || tenants.All(t => t is not null))
            .WithMessage("Tenant entries cannot be null.");
        RuleFor(x => x.Tenants)
            .Must(tenants => tenants is null || tenants.Where(t => t is not null).Select(t => t.TenantId).Distinct().Count() == tenants.Count)
            .WithMessage("Duplicate tenants are not allowed on a lease.");
        RuleFor(x => x.Tenants)
            .Must(tenants => tenants is null || tenants.Count(t => t is not null && t.Role == LeaseTenantRole.Primary) <= 1)
            .WithMessage("Only one primary tenant is allowed per lease.");
        RuleForEach(x => x.Tenants)
            .ChildRules(item =>
            {
                item.RuleFor(t => t.TenantId).GreaterThan(0);
                item.RuleFor(t => t.Role).IsInEnum();
            });
        RuleFor(x => x.StartDateUtc).LessThan(x => x.EndDateUtc).WithMessage("Start must be before End.");
        RuleFor(x => x.MonthlyRent).GreaterThanOrEqualTo(0);
        RuleFor(x => x.SecurityDeposit).GreaterThanOrEqualTo(0);
    }
}
