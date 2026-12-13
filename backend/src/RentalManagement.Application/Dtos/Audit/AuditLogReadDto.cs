namespace RentalManagement.Application.Dtos.Audit;

public sealed class AuditLogReadDto
{
    public int Id { get; init; }
    public string Actor { get; init; } = string.Empty;
    public string Action { get; init; } = string.Empty;
    public string EntityName { get; init; } = string.Empty;
    public int? EntityId { get; init; }
    public string? Details { get; init; }
    public DateTime AtUtc { get; init; }
}
