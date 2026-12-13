using RentalManagement.Application.Dtos.Documents;
using FluentValidation;

namespace RentalManagement.Application.Validators.Documents;

public sealed class LeaseAgreementCreateValidator : AbstractValidator<LeaseAgreementCreateDto>
{
    public LeaseAgreementCreateValidator()
    {
        RuleFor(x => x.LeaseId).GreaterThan(0);
        RuleFor(x => x.MonthlyRent).GreaterThanOrEqualTo(0).When(x => x.MonthlyRent.HasValue);
        RuleFor(x => x.SecurityDeposit).GreaterThanOrEqualTo(0).When(x => x.SecurityDeposit.HasValue);
        RuleFor(x => x.PaymentDueDay)
            .InclusiveBetween(1, 28)
            .When(x => x.PaymentDueDay.HasValue);
        RuleFor(x => x.TermsText).MaximumLength(10_000).When(x => x.TermsText is not null);
        RuleFor(x => x.StartDateUtc)
            .LessThan(x => x.EndDateUtc)
            .WithMessage("Start must be before End.")
            .When(x => x.StartDateUtc.HasValue && x.EndDateUtc.HasValue);
    }
}

public sealed class LeaseAgreementUpdateValidator : AbstractValidator<LeaseAgreementUpdateDto>
{
    public LeaseAgreementUpdateValidator()
    {
        RuleFor(x => x.StartDateUtc)
            .LessThan(x => x.EndDateUtc)
            .WithMessage("Start must be before End.");
        RuleFor(x => x.MonthlyRent).GreaterThanOrEqualTo(0);
        RuleFor(x => x.SecurityDeposit).GreaterThanOrEqualTo(0);
        RuleFor(x => x.PaymentDueDay).InclusiveBetween(1, 28);
        RuleFor(x => x.TermsText).NotEmpty().MaximumLength(10_000);
    }
}

public sealed class TenantSignAgreementValidator : AbstractValidator<TenantSignAgreementDto>
{
    public TenantSignAgreementValidator()
    {
        RuleFor(x => x.SignerName.Trim()).NotEmpty().MinimumLength(2).MaximumLength(100);
        RuleFor(x => x.Consent)
            .Equal(true)
            .WithMessage("Electronic signature consent is required.");
    }
}

public sealed class LeaseAgreementVoidValidator : AbstractValidator<LeaseAgreementVoidDto>
{
    public LeaseAgreementVoidValidator()
    {
        RuleFor(x => x.Reason.Trim()).NotEmpty().MinimumLength(3).MaximumLength(500);
    }
}

public sealed class LeaseAgreementRenewValidator : AbstractValidator<LeaseAgreementRenewDto>
{
    public LeaseAgreementRenewValidator()
    {
        RuleFor(x => x.MonthlyRent).GreaterThanOrEqualTo(0).When(x => x.MonthlyRent.HasValue);
        RuleFor(x => x.SecurityDeposit).GreaterThanOrEqualTo(0).When(x => x.SecurityDeposit.HasValue);
        RuleFor(x => x.PaymentDueDay)
            .InclusiveBetween(1, 28)
            .When(x => x.PaymentDueDay.HasValue);
        RuleFor(x => x.TermsText).MaximumLength(10_000).When(x => x.TermsText is not null);
        RuleFor(x => x.StartDateUtc)
            .LessThan(x => x.EndDateUtc)
            .WithMessage("Start must be before End.")
            .When(x => x.StartDateUtc.HasValue && x.EndDateUtc.HasValue);
    }
}
