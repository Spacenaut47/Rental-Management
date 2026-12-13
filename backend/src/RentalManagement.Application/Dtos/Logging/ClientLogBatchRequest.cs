using System.ComponentModel.DataAnnotations;

namespace RentalManagement.Application.Dtos.Logging;

public sealed class ClientLogBatchRequest
{
    [Required]
    [MinLength(1)]
    [MaxLength(20)]
    public required List<ClientLogEntry> Entries { get; init; }
}

public sealed class ClientLogEntry
{
    [Required]
    [RegularExpression("(?i)^(trace|debug|log|info|warn|error)$")]
    public required string Level { get; init; }

    [Required]
    [StringLength(3000, MinimumLength = 1)]
    public required string Message { get; init; }

    public DateTimeOffset? TimestampUtc { get; init; }
}
