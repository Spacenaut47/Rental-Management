using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.Exports;

public sealed class ExportQuery
{
    public string? Search { get; set; }
    public string? SortBy { get; set; }
    public string? SortDir { get; set; }
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int? PropertyId { get; set; }
    public int? UnitId { get; set; }
    public int? TenantId { get; set; }
    public int? LeaseId { get; set; }
    public PaymentMethod? Method { get; set; }
    public DateTime? FromUtc { get; set; }
    public DateTime? ToUtc { get; set; }
    public bool? Active { get; set; }
    public string? Entity { get; set; }
}
