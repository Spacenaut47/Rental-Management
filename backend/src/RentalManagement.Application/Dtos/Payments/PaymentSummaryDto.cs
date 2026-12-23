namespace RentalManagement.Application.Dtos.Payments;

public sealed record PaymentSummaryDto
{
    public decimal Collected { get; init; }
    public decimal Pending { get; init; }
    public decimal Overdue { get; init; }
    public int PaymentCount { get; init; }
}
