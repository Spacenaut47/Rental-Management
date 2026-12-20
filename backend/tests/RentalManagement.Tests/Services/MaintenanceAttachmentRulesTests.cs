using FluentAssertions;
using RentalManagement.Application.Common;
using RentalManagement.Application.Dtos.Maintenance;
using Xunit;

namespace RentalManagement.Tests.Services;

public class MaintenanceAttachmentRulesTests
{
    [Fact]
    public void Validate_DetectsSupportedImageTypesFromMagicBytes()
    {
        var cases = new (byte[] Content, string Expected)[]
        {
            ([0xFF, 0xD8, 0xFF, 0xE0, 0x00], MaintenanceAttachmentRules.Jpeg),
            ([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00], MaintenanceAttachmentRules.Png),
            ([(byte)'R', (byte)'I', (byte)'F', (byte)'F', 1, 2, 3, 4, (byte)'W', (byte)'E', (byte)'B', (byte)'P'],
                MaintenanceAttachmentRules.WebP)
        };

        foreach (var (content, expected) in cases)
        {
            var upload = new MaintenanceAttachmentUploadDto
            {
                FileName = "photo.bin",
                ContentType = "application/octet-stream",
                Content = content
            };

            MaintenanceAttachmentRules.Validate(upload).Should().Be(expected);
        }
    }

    [Fact]
    public void Validate_RejectsEmptyOversizedAndUnsupportedUploads()
    {
        var empty = () => MaintenanceAttachmentRules.Validate(new MaintenanceAttachmentUploadDto
        {
            FileName = "empty.png",
            ContentType = "image/png",
            Content = []
        });
        var oversized = () => MaintenanceAttachmentRules.Validate(new MaintenanceAttachmentUploadDto
        {
            FileName = "big.png",
            ContentType = "image/png",
            Content = new byte[MaintenanceAttachmentRules.MaxSizeBytes + 1]
        });
        var unsupported = () => MaintenanceAttachmentRules.Validate(new MaintenanceAttachmentUploadDto
        {
            FileName = "notes.txt",
            ContentType = "image/png",
            Content = "plain text"u8.ToArray()
        });

        empty.Should().Throw<ArgumentException>().WithMessage("The photo is empty.");
        oversized.Should().Throw<ArgumentException>()
            .WithMessage("Each photo must be 5 MB or smaller.");
        unsupported.Should().Throw<ArgumentException>()
            .WithMessage("Only JPEG, PNG, or WebP images are supported.");
    }

    [Fact]
    public void DetectContentType_ReturnsNullForShortOrUnknownContent()
    {
        MaintenanceAttachmentRules.DetectContentType([]).Should().BeNull();
        MaintenanceAttachmentRules.DetectContentType([0xFF, 0xD8]).Should().BeNull();
        MaintenanceAttachmentRules.DetectContentType("GIF89a"u8).Should().BeNull();
        MaintenanceAttachmentRules.DetectContentType(
            [(byte)'R', (byte)'I', (byte)'F', (byte)'F', 1, 2, 3, 4, (byte)'A', (byte)'V', (byte)'I', (byte)' '])
            .Should().BeNull();
    }

    [Fact]
    public void NormalizeFileName_StripsPathsTrimsAndFallsBack()
    {
        MaintenanceAttachmentRules.NormalizeFileName("../folder/photo.png")
            .Should().Be("photo.png");
        MaintenanceAttachmentRules.NormalizeFileName("  spaced.png  ").Should().Be("spaced.png");
        MaintenanceAttachmentRules.NormalizeFileName(null).Should().Be("photo");
        MaintenanceAttachmentRules.NormalizeFileName("   ").Should().Be("photo");
        MaintenanceAttachmentRules.NormalizeFileName("folder/").Should().Be("photo");
    }

    [Fact]
    public void NormalizeFileName_TruncatesToTheMaximumLength()
    {
        var shortName = new string('a', 20) + ".png";
        var longName = new string('b', MaintenanceAttachmentRules.MaxFileNameLength + 50) + ".png";

        MaintenanceAttachmentRules.NormalizeFileName(shortName).Should().Be(shortName);
        var normalized = MaintenanceAttachmentRules.NormalizeFileName(longName);
        normalized.Should().HaveLength(MaintenanceAttachmentRules.MaxFileNameLength);
        normalized.Should().Be(longName[..MaintenanceAttachmentRules.MaxFileNameLength]);
    }
}
