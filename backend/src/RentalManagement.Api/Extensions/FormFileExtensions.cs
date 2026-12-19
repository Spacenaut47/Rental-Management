using RentalManagement.Application.Dtos.Maintenance;

namespace RentalManagement.Api.Extensions;

public static class FormFileExtensions
{
    /// <summary>
    /// Reads a multipart upload into the Application-layer DTO. The controller
    /// caps the request size; content validation happens in the service.
    /// </summary>
    public static async Task<MaintenanceAttachmentUploadDto> ToMaintenanceAttachmentAsync(
        this IFormFile file,
        CancellationToken cancellationToken = default)
    {
        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        return new MaintenanceAttachmentUploadDto
        {
            FileName = file.FileName,
            ContentType = file.ContentType,
            Content = buffer.ToArray()
        };
    }
}
