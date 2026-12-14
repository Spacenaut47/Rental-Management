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
        RuleFor(x => x.SignerName)
            .Cascade(CascadeMode.Stop)
            .NotEmpty()
            .Must(name => name.Trim().Length >= 2)
            .WithMessage("Signer name must be at least 2 characters.")
            .Must(name => name.Trim().Length <= 100)
            .WithMessage("Signer name must not exceed 100 characters.");
        RuleFor(x => x.Consent)
            .Equal(true)
            .WithMessage("Electronic signature consent is required.");
    }
}

public sealed class LeaseAgreementVoidValidator : AbstractValidator<LeaseAgreementVoidDto>
{
    public LeaseAgreementVoidValidator()
    {
        RuleFor(x => x.Reason)
            .Cascade(CascadeMode.Stop)
            .NotEmpty()
            .Must(reason => reason.Trim().Length >= 3)
            .WithMessage("Void reason must be at least 3 characters.")
            .Must(reason => reason.Trim().Length <= 500)
            .WithMessage("Void reason must not exceed 500 characters.");
    }
}

public sealed class LeaseAgreementIssueValidator : AbstractValidator<LeaseAgreementIssueDto>
{
    public LeaseAgreementIssueValidator()
    {
        RuleFor(x => x.ManagerSignerName)
            .Must(name => string.IsNullOrWhiteSpace(name) || name.Trim().Length <= 100)
            .WithMessage("Manager signer name must not exceed 100 characters.");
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
