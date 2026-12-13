using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.Payments;

public class PaymentUpdateDto
{
    public required decimal Amount { get; set; }
    public PaymentMethod Method { get; set; } = PaymentMethod.Cash;
    public string? Reference { get; set; }
    public string? Notes { get; set; }
}
