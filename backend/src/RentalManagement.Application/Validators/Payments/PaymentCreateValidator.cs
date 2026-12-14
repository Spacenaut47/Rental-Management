using RentalManagement.Application.Dtos.Payments;
using FluentValidation;

namespace RentalManagement.Application.Validators.Payments;

public class PaymentCreateValidator : AbstractValidator<PaymentCreateDto>
{
    public PaymentCreateValidator() : this(TimeProvider.System)
    {
    }

    public PaymentCreateValidator(TimeProvider timeProvider)
    {
        ArgumentNullException.ThrowIfNull(timeProvider);

        RuleFor(x => x.LeaseId).GreaterThan(0);
        RuleFor(x => x.Amount).GreaterThan(0);
        RuleFor(x => x.PaidOnUtc)
            .Must(value => value is null || value.Value <= timeProvider.GetUtcNow().UtcDateTime)
            .WithMessage("Payment date cannot be in the future.");
        RuleFor(x => x.Method).IsInEnum();
        RuleFor(x => x.Reference).MaximumLength(200);
        RuleFor(x => x.Notes).MaximumLength(1000);
    }
}
