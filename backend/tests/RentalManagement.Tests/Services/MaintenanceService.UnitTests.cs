using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Common;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services;

public class MaintenanceServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    private const string Actor = "unittest";

    [Fact]
    public async Task CreateAsync_AddsRequest_SavesAndLogs()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var created = await service.CreateAsync(
            new MaintenanceCreateDto
            {
                PropertyId = 1,
                Title = "Broken AC",
                Description = "AC not cooling"
            },
            Actor,
            TestContext.Current.CancellationToken);

        created.Should().NotBeNull();
        created.Id.Should().BePositive();
        created.Title.Should().Be("Broken AC");
        created.Status.Should().Be(MaintenanceStatus.Open);

        var persisted = await database.Db.MaintenanceRequests
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Title.Should().Be("Broken AC");

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Actor.Should().Be(Actor);
        audit.Action.Should().Be("Created");
        audit.EntityName.Should().Be(nameof(MaintenanceRequest));
        audit.EntityId.Should().Be(created.Id);
        audit.Details.Should().Be("Broken AC");
    }

    [Fact]
    public async Task CreateAsync_Throws_WhenPropertyMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var act = () => CreateService(database.Db).CreateAsync(
            new MaintenanceCreateDto { PropertyId = 404, Title = "Leak" }, Actor);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("Property does not exist.");
    }

    [Fact]
    public async Task GetAsync_ReturnsFilteredResults()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        database.Db.MaintenanceRequests.AddRange(
            new MaintenanceRequest { Id = 1, PropertyId = 1, Title = "Leak" },
            new MaintenanceRequest { Id = 2, PropertyId = 2, Title = "AC Issue" });
        // No Property rows: queries filter on MaintenanceRequests.PropertyId
        // only, which does not require the FK targets to exist in the
        // in-memory-style seed below — but SQLite enforces FKs, so add them.
        database.Db.Properties.AddRange(
            new Property
            {
                Id = 1,
                Name = "P1",
                AddressLine1 = "1",
                City = "C",
                State = "S",
                Zip = "Z",
                Country = "X"
            },
            new Property
            {
                Id = 2,
                Name = "P2",
                AddressLine1 = "2",
                City = "C",
                State = "S",
                Zip = "Z",
                Country = "X"
            });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var results = await service.GetAsync(
            new PagedQuery(),
            propertyId: 1,
            cancellationToken: TestContext.Current.CancellationToken);

        results.Items.Should().ContainSingle(r => r.Title == "Leak");
    }

    [Fact]
    public async Task GetById_ReturnsNull_WhenMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var result = await CreateService(database.Db).GetByIdAsync(
            999, TestContext.Current.CancellationToken);

        result.Should().BeNull();
    }

    [Fact]
    public async Task UpdateAsync_Updates_WhenExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 10, PropertyId = 1, Title = "Old" });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var updated = await service.UpdateAsync(
            10,
            new MaintenanceUpdateDto
            {
                Title = "Updated",
                Description = "Fixed",
                Priority = MaintenancePriority.Low,
                Status = MaintenanceStatus.InProgress
            },
            Actor,
            TestContext.Current.CancellationToken);

        updated.Should().NotBeNull();
        updated!.Title.Should().Be("Updated");
        updated.UpdatedAtUtc.Should().Be(Now.UtcDateTime);

        var persisted = await database.Db.MaintenanceRequests
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Title.Should().Be("Updated");
        persisted.Status.Should().Be(MaintenanceStatus.InProgress);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Updated");
        audit.EntityId.Should().Be(10);
    }

    [Fact]
    public async Task UpdateAsync_Updates_WhenConcurrencyTokenMatches()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        var previousUpdate = Now.UtcDateTime.AddMinutes(-5);
        database.Db.MaintenanceRequests.Add(new MaintenanceRequest
        {
            Id = 12,
            PropertyId = 1,
            Title = "Old",
            UpdatedAtUtc = previousUpdate
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var updated = await service.UpdateAsync(
            12,
            new MaintenanceUpdateDto
            {
                Title = "Updated",
                Status = MaintenanceStatus.Resolved,
                UpdatedAtUtc = previousUpdate
            },
            Actor,
            TestContext.Current.CancellationToken);

        updated.Should().NotBeNull();
        updated!.Title.Should().Be("Updated");
        updated.Status.Should().Be(MaintenanceStatus.Resolved);
        updated.UpdatedAtUtc.Should().Be(Now.UtcDateTime);
    }

    [Fact]
    public async Task UpdateAsync_Throws_WhenConcurrencyTokenIsStale()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(new MaintenanceRequest
        {
            Id = 13,
            PropertyId = 1,
            Title = "Current title",
            UpdatedAtUtc = Now.UtcDateTime
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.UpdateAsync(
            13,
            new MaintenanceUpdateDto
            {
                Title = "Stale edit",
                Status = MaintenanceStatus.InProgress,
                UpdatedAtUtc = Now.UtcDateTime.AddMinutes(-5)
            },
            Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Maintenance request was modified by another user.*");

        var persisted = await database.Db.MaintenanceRequests
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Title.Should().Be("Current title");
        persisted.Status.Should().Be(MaintenanceStatus.Open);
    }

    [Fact]
    public async Task UpdateAsync_Throws_WhenReopeningClosedRequest()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(new MaintenanceRequest
        {
            Id = 11,
            PropertyId = 1,
            Title = "Closed one",
            Status = MaintenanceStatus.Closed
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.UpdateAsync(
            11,
            new MaintenanceUpdateDto
            {
                Title = "Closed one",
                Status = MaintenanceStatus.Open
            },
            Actor);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Closed maintenance requests cannot be reopened.");
    }

    [Fact]
    public async Task DeleteAsync_Removes_WhenExists()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 20, PropertyId = 1, Title = "DeleteMe" });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var deleted = await service.DeleteAsync(
            20, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeTrue();
        (await database.Db.MaintenanceRequests
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("Deleted");
        audit.EntityId.Should().Be(20);
    }

    [Fact]
    public async Task DeleteAsync_ReturnsFalse_WhenNotFound()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        var deleted = await CreateService(database.Db).DeleteAsync(
            999, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeFalse();
    }

    [Fact]
    public async Task UploadAttachmentAsync_AddsPhoto_WhenValid()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 30, PropertyId = 1, Title = "Leaky tap" });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var created = await service.UploadAttachmentAsync(
            30,
            new MaintenanceAttachmentUploadDto
            {
                FileName = "photo.png",
                ContentType = "image/png",
                Content = PngBytes()
            },
            Actor,
            TestContext.Current.CancellationToken);

        created.Should().NotBeNull();
        created!.MaintenanceRequestId.Should().Be(30);
        created.FileName.Should().Be("photo.png");
        created.ContentType.Should().Be("image/png");
        created.SizeBytes.Should().Be(PngBytes().Length);

        var persisted = await database.Db.MaintenanceAttachments
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        persisted.Content.Should().Equal(PngBytes());

        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("AttachmentAdded");
        audit.EntityId.Should().Be(30);
    }

    [Fact]
    public async Task UploadAttachmentAsync_RejectsUnsupportedContent()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 31, PropertyId = 1, Title = "Leak" });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.UploadAttachmentAsync(
            31,
            new MaintenanceAttachmentUploadDto
            {
                FileName = "notes.txt",
                ContentType = "image/png",
                Content = "not really an image"u8.ToArray()
            },
            Actor);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("Only JPEG, PNG, or WebP images are supported.");
    }

    [Fact]
    public async Task UploadAttachmentAsync_RejectsOversizedPhoto()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 32, PropertyId = 1, Title = "Leak" });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var oversized = PngBytes((int)MaintenanceAttachmentRules.MaxSizeBytes + 1);
        var act = () => service.UploadAttachmentAsync(
            32,
            new MaintenanceAttachmentUploadDto
            {
                FileName = "big.png",
                ContentType = "image/png",
                Content = oversized
            },
            Actor);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("Each photo must be 5 MB or smaller.");
    }

    [Fact]
    public async Task UploadAttachmentAsync_RejectsMoreThanTheLimit()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 33, PropertyId = 1, Title = "Leak" });
        for (var i = 0; i < MaintenanceAttachmentRules.MaxAttachmentsPerRequest; i++)
        {
            database.Db.MaintenanceAttachments.Add(new MaintenanceAttachment
            {
                MaintenanceRequestId = 33,
                FileName = $"photo-{i}.png",
                ContentType = "image/png",
                SizeBytes = PngBytes().Length,
                Content = PngBytes()
            });
        }
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var act = () => service.UploadAttachmentAsync(
            33,
            new MaintenanceAttachmentUploadDto
            {
                FileName = "extra.png",
                ContentType = "image/png",
                Content = PngBytes()
            },
            Actor);

        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("A maintenance request can have at most 5 photos.");
    }

    [Fact]
    public async Task UploadAttachmentAsync_ReturnsNull_WhenRequestMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);

        var created = await service.UploadAttachmentAsync(
            404,
            new MaintenanceAttachmentUploadDto
            {
                FileName = "photo.png",
                ContentType = "image/png",
                Content = PngBytes()
            },
            Actor,
            TestContext.Current.CancellationToken);

        created.Should().BeNull();
    }

    [Fact]
    public async Task GetAttachmentContentAsync_ReturnsStoredBytes()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 34, PropertyId = 1, Title = "Leak" });
        database.Db.MaintenanceAttachments.Add(new MaintenanceAttachment
        {
            Id = 3,
            MaintenanceRequestId = 34,
            FileName = "photo.jpg",
            ContentType = "image/jpeg",
            SizeBytes = JpegBytes().Length,
            Content = JpegBytes()
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var content = await service.GetAttachmentContentAsync(
            34, 3, TestContext.Current.CancellationToken);

        content.Should().NotBeNull();
        content!.ContentType.Should().Be("image/jpeg");
        content.FileName.Should().Be("photo.jpg");
        content.Content.Should().Equal(JpegBytes());
    }

    [Fact]
    public async Task DeleteAttachmentAsync_RemovesPhoto()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 35, PropertyId = 1, Title = "Leak" });
        database.Db.MaintenanceAttachments.Add(new MaintenanceAttachment
        {
            Id = 4,
            MaintenanceRequestId = 35,
            FileName = "photo.webp",
            ContentType = "image/webp",
            SizeBytes = WebpBytes().Length,
            Content = WebpBytes()
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var deleted = await service.DeleteAttachmentAsync(
            35, 4, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeTrue();
        (await database.Db.MaintenanceAttachments
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(0);
        var audit = await database.Db.AuditLogs
            .AsNoTracking()
            .SingleAsync(TestContext.Current.CancellationToken);
        audit.Action.Should().Be("AttachmentDeleted");
    }

    [Fact]
    public async Task DeleteAttachmentAsync_ReturnsFalse_WhenMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var deleted = await CreateService(database.Db).DeleteAttachmentAsync(
            1, 404, Actor, TestContext.Current.CancellationToken);
        deleted.Should().BeFalse();
    }

    [Fact]
    public async Task GetAttachmentsAsync_ReturnsMetadata_WithoutLoadingContent()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 36, PropertyId = 1, Title = "Leak" });
        database.Db.MaintenanceAttachments.AddRange(
            new MaintenanceAttachment
            {
                Id = 5,
                MaintenanceRequestId = 36,
                FileName = "first.png",
                ContentType = "image/png",
                SizeBytes = PngBytes().Length,
                Content = PngBytes(),
                UploadedBy = Actor,
                CreatedAtUtc = Now.UtcDateTime.AddMinutes(-1)
            },
            new MaintenanceAttachment
            {
                Id = 6,
                MaintenanceRequestId = 36,
                FileName = "second.jpg",
                ContentType = "image/jpeg",
                SizeBytes = JpegBytes().Length,
                Content = JpegBytes(),
                UploadedBy = "other",
                CreatedAtUtc = Now.UtcDateTime
            });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var attachments = await service.GetAttachmentsAsync(
            36, TestContext.Current.CancellationToken);

        attachments.Should().HaveCount(2);
        attachments[0].MaintenanceRequestId.Should().Be(36);
        attachments[0].FileName.Should().Be("first.png");
        attachments[0].ContentType.Should().Be("image/png");
        attachments[0].SizeBytes.Should().Be(PngBytes().Length);
        attachments[0].UploadedBy.Should().Be(Actor);
        attachments[1].FileName.Should().Be("second.jpg");
        database.Db.ChangeTracker.Entries<MaintenanceAttachment>().Should().BeEmpty();
    }

    [Fact]
    public async Task GetAttachmentsAsync_ReturnsEmpty_WhenRequestHasNoAttachments()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 37, PropertyId = 1, Title = "Leak" });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var attachments = await service.GetAttachmentsAsync(
            37, TestContext.Current.CancellationToken);

        attachments.Should().BeEmpty();
    }

    [Fact]
    public async Task GetAttachmentsAsync_ThrowsNotFound_WhenRequestMissing()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var service = CreateService(database.Db);

        var act = () => service.GetAttachmentsAsync(404, TestContext.Current.CancellationToken);

        await act.Should().ThrowAsync<KeyNotFoundException>();
    }

    [Fact]
    public async Task UploadAttachmentAsync_DetectsContentTypeAndBoundsFileName()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.Add(
            new MaintenanceRequest { Id = 38, PropertyId = 1, Title = "Leak" });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);
        var longName = new string('a', 240) + ".png";

        var created = await service.UploadAttachmentAsync(
            38,
            new MaintenanceAttachmentUploadDto
            {
                FileName = $"../{longName}",
                ContentType = "text/plain",
                Content = PngBytes()
            },
            Actor,
            TestContext.Current.CancellationToken);

        created.Should().NotBeNull();
        created!.ContentType.Should().Be("image/png");
        created.FileName.Should().HaveLength(MaintenanceAttachmentRules.MaxFileNameLength);
        created.FileName.Should().Be(longName[..MaintenanceAttachmentRules.MaxFileNameLength]);
    }

    [Fact]
    public async Task GetAttachmentContentAsync_ReturnsNull_WhenAttachmentMissingOrMismatched()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.AddRange(
            new MaintenanceRequest { Id = 39, PropertyId = 1, Title = "Leak" },
            new MaintenanceRequest { Id = 40, PropertyId = 1, Title = "Other leak" });
        database.Db.MaintenanceAttachments.Add(new MaintenanceAttachment
        {
            Id = 7,
            MaintenanceRequestId = 39,
            FileName = "photo.jpg",
            ContentType = "image/jpeg",
            SizeBytes = JpegBytes().Length,
            Content = JpegBytes()
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var missing = await service.GetAttachmentContentAsync(
            39, 404, TestContext.Current.CancellationToken);
        var mismatched = await service.GetAttachmentContentAsync(
            40, 7, TestContext.Current.CancellationToken);

        missing.Should().BeNull();
        mismatched.Should().BeNull();
    }

    [Fact]
    public async Task DeleteAttachmentAsync_ReturnsFalse_WhenAttachmentBelongsToAnotherRequest()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperty(database.Db);
        database.Db.MaintenanceRequests.AddRange(
            new MaintenanceRequest { Id = 41, PropertyId = 1, Title = "Leak" },
            new MaintenanceRequest { Id = 42, PropertyId = 1, Title = "Other leak" });
        database.Db.MaintenanceAttachments.Add(new MaintenanceAttachment
        {
            Id = 8,
            MaintenanceRequestId = 41,
            FileName = "photo.webp",
            ContentType = "image/webp",
            SizeBytes = WebpBytes().Length,
            Content = WebpBytes()
        });
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();
        var service = CreateService(database.Db);

        var deleted = await service.DeleteAttachmentAsync(
            42, 8, Actor, TestContext.Current.CancellationToken);

        deleted.Should().BeFalse();
        (await database.Db.MaintenanceAttachments
            .AsNoTracking()
            .CountAsync(TestContext.Current.CancellationToken)).Should().Be(1);
    }

    private static byte[] PngBytes(int length = 32)
    {
        var bytes = new byte[length];
        ((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).CopyTo(bytes);
        return bytes;
    }

    private static byte[] JpegBytes() => [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A];

    private static byte[] WebpBytes() =>
        [(byte)'R', (byte)'I', (byte)'F', (byte)'F', 4, 0, 0, 0, (byte)'W', (byte)'E', (byte)'B', (byte)'P'];

    private static MaintenanceService CreateService(
        AppDbContext db,
        IAuditLogWriter? audit = null) =>
        new(
            new MaintenanceStore(db),
            new MaintenanceQueries(db),
            new PropertyStore(db),
            new UnitStore(db),
            new TenantStore(db),
            new LeaseStore(db),
            new UnitOfWork(db),
            audit ?? new AuditLogWriter(db),
            TestMapper.Create(),
            new FixedTimeProvider(Now));

    private static void SeedProperty(AppDbContext db) =>
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Test Property",
            AddressLine1 = "123",
            City = "C",
            State = "S",
            Zip = "Z",
            Country = "X"
        });
}
