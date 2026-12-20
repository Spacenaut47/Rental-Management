using RentalManagement.Application.Dtos.Maintenance;

namespace RentalManagement.Application.Common;

/// <summary>
/// Shared limits and content checks for maintenance photo attachments. The
/// content type is decided from the file's magic bytes, never from the
/// extension or the client-supplied header.
/// </summary>
public static class MaintenanceAttachmentRules
{
    public const int MaxAttachmentsPerRequest = 5;
    public const int MaxFileNameLength = 200;
    public const long MaxSizeBytes = 5 * 1024 * 1024;

    public const string Jpeg = "image/jpeg";
    public const string Png = "image/png";
    public const string WebP = "image/webp";

    /// <summary>
    /// Validates an upload and returns the content type detected from its
    /// bytes. Throws <see cref="ArgumentException"/> with a user-facing message
    /// when the file is empty, too large, or not a supported image.
    /// </summary>
    public static string Validate(MaintenanceAttachmentUploadDto upload)
    {
        ArgumentNullException.ThrowIfNull(upload);

        if (upload.Content.Length == 0)
            throw new ArgumentException("The photo is empty.");

        if (upload.Content.Length > MaxSizeBytes)
            throw new ArgumentException(
                $"Each photo must be {MaxSizeBytes / (1024 * 1024)} MB or smaller.");

        return DetectContentType(upload.Content)
            ?? throw new ArgumentException("Only JPEG, PNG, or WebP images are supported.");
    }

    /// <summary>Returns a safe display name derived from the client file name.</summary>
    public static string NormalizeFileName(string? fileName)
    {
        var name = Path.GetFileName(fileName ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(name)) return "photo";
        return name.Length <= MaxFileNameLength ? name : name[..MaxFileNameLength];
    }

    public static string? DetectContentType(ReadOnlySpan<byte> content)
    {
        // JPEG: FF D8 FF
        if (content.Length >= 3 &&
            content[0] == 0xFF && content[1] == 0xD8 && content[2] == 0xFF)
            return Jpeg;

        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (content.Length >= 8 &&
            content[0] == 0x89 && content[1] == 0x50 && content[2] == 0x4E && content[3] == 0x47 &&
            content[4] == 0x0D && content[5] == 0x0A && content[6] == 0x1A && content[7] == 0x0A)
            return Png;

        // WebP: "RIFF" <size> "WEBP"
        if (content.Length >= 12 &&
            content[0] == (byte)'R' && content[1] == (byte)'I' &&
            content[2] == (byte)'F' && content[3] == (byte)'F' &&
            content[8] == (byte)'W' && content[9] == (byte)'E' &&
            content[10] == (byte)'B' && content[11] == (byte)'P')
            return WebP;

        return null;
    }
}
