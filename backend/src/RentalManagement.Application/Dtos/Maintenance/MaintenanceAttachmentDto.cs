namespace RentalManagement.Application.Dtos.Maintenance;

public class MaintenanceAttachmentDto
{
    public int Id { get; set; }
    public int MaintenanceRequestId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public string? UploadedBy { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

/// <summary>
/// Upload payload already read out of the multipart request by the API layer,
/// so the Application project stays free of ASP.NET Core types.
/// </summary>
public class MaintenanceAttachmentUploadDto
{
    public required string FileName { get; set; }
    public required string ContentType { get; set; }
    public required byte[] Content { get; set; }
}

public class MaintenanceAttachmentContentDto
{
    public required byte[] Content { get; set; }
    public required string ContentType { get; set; }
    public required string FileName { get; set; }
}
