namespace RentalManagement.Domain.Entities;

/// <summary>
/// A photo attached to a maintenance request. The bytes are kept in the
/// database alongside the request so a single backup covers both, matching the
/// way lease agreement PDFs are stored.
/// </summary>
public class MaintenanceAttachment
{
    public int Id { get; set; }
    public required int MaintenanceRequestId { get; set; }

    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public long SizeBytes { get; set; }
    public byte[] Content { get; set; } = [];

    /// <summary>Username of the staff member or tenant account that uploaded it.</summary>
    public string? UploadedBy { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public MaintenanceRequest? MaintenanceRequest { get; set; }
}
