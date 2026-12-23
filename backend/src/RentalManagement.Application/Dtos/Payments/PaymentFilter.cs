using RentalManagement.Domain.Enums;

namespace RentalManagement.Application.Dtos.Payments;

public sealed record PaymentFilter(
    int? PropertyId = null,
    int? LeaseId = null,
    int? TenantId = null,
    PaymentMethod? Method = null,
    DateTime? FromUtc = null,
    DateTime? ToUtc = null);
