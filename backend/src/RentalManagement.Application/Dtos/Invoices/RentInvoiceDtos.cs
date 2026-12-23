using RentalManagement.Application.Common;
using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.Invoices;

public sealed class RentInvoiceCreateDto
{
    public required int LeaseId { get; set; }
    public ChargeType Type { get; set; } = ChargeType.Rent;
    public required DateOnly BillingPeriodStart { get; set; }
    public required DateOnly BillingPeriodEnd { get; set; }
    public required DateOnly DueDate { get; set; }
    public decimal Amount { get; set; }
    public string? Description { get; set; }
}

public sealed class RentInvoiceVoidDto
{
    public Guid? ConcurrencyStamp { get; set; }
}

public sealed record RentInvoiceFilter(
    int? LeaseId = null,
    int? PropertyId = null,
    int? TenantId = null,
    InvoiceStatus? Status = null,
    ChargeType? Type = null,
    bool? OverdueOnly = null,
    bool? OpenOnly = null);

public sealed class RentInvoiceReadDto
{
    public int Id { get; set; }
    public string Code => EntityCodes.Invoice(Id);
    public int LeaseId { get; set; }
    public string LeaseCode => EntityCodes.Lease(LeaseId);
    public int? PropertyId { get; set; }
    public string? PropertyName { get; set; }
    public string? UnitNumber { get; set; }
    public string? TenantName { get; set; }
    public ChargeType Type { get; set; }
    public DateOnly BillingPeriodStart { get; set; }
    public DateOnly BillingPeriodEnd { get; set; }
    public DateOnly DueDate { get; set; }
    public decimal Amount { get; set; }
    public decimal AmountPaid { get; set; }
    public decimal BalanceDue { get; set; }
    public InvoiceStatus Status { get; set; }
    public bool IsOverdue { get; set; }
    public string? Description { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? VoidedAtUtc { get; set; }
    public Guid ConcurrencyStamp { get; set; }
}

public sealed class LeaseLedgerBalanceDto
{
    public int LeaseId { get; set; }
    public decimal TotalCharged { get; set; }
    public decimal TotalPaid { get; set; }
    public decimal BalanceDue { get; set; }
    public decimal OverdueBalance { get; set; }
    public decimal CreditBalance { get; set; }
}
