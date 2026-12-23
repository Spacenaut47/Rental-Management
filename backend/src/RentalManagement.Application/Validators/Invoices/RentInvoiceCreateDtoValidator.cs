using FluentValidation;
using RentalManagement.Application.Dtos.Invoices;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Validators.Invoices;

public sealed class RentInvoiceCreateDtoValidator : AbstractValidator<RentInvoiceCreateDto>
{
    public RentInvoiceCreateDtoValidator()
    {
        RuleFor(x => x.LeaseId).GreaterThan(0);
        RuleFor(x => x.Type)
            .IsInEnum()
            .NotEqual(ChargeType.DepositRefund)
            .WithMessage("Deposit refunds cannot be issued as debit charges.");
        RuleFor(x => x.BillingPeriodStart)
            .LessThan(x => x.BillingPeriodEnd)
            .WithMessage("Billing period start must be before end.");
        RuleFor(x => x.Amount).GreaterThan(0);
        RuleFor(x => x.Description).MaximumLength(500);
    }
}
