using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace RentalManagement.Tests.Integration;

public sealed class MaintenanceAttachmentIntegrationTests(ApiIntegrationFactory factory)
    : IClassFixture<ApiIntegrationFactory>
{
    private static readonly byte[] PngBytes =
        [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D];

    private static readonly byte[] WebpBytes =
        [.. "RIFF"u8, 0x24, 0x00, 0x00, 0x00, .. "WEBP"u8, 0x56, 0x50, 0x38, 0x20];

    private static readonly byte[] OversizedPng =
        [.. PngBytes, .. new byte[5 * 1024 * 1024]];

    private readonly HttpClient _client = factory.CreateClient();
    private CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task StaffCanUploadListDownloadAndDeleteAttachment()
    {
        var admin = await LoginAsAdminAsync();
        var propertyId = await CreatePropertyAsync(admin);
        var unitId = await CreateUnitAsync(admin, propertyId);
        var requestId = await CreateMaintenanceRequestAsync(admin, propertyId, unitId);
        var staff = await CreateStaffTokenAsync();

        var empty = await GetJsonAsync($"/api/maintenance/{requestId}/attachments", staff);
        Assert.Empty(empty.EnumerateArray());

        // The declared content type is deliberately wrong: the server must
        // decide the type from the bytes.
        var created = await UploadAttachmentAsync(
            $"/api/maintenance/{requestId}/attachments",
            staff,
            PngBytes,
            fileName: "photo.png",
            declaredContentType: "text/plain");
        var attachmentId = created.GetProperty("id").GetInt32();
        Assert.Equal("image/png", created.GetProperty("contentType").GetString());
        Assert.Equal("photo.png", created.GetProperty("fileName").GetString());
        Assert.Equal(PngBytes.Length, created.GetProperty("sizeBytes").GetInt64());

        var list = await GetJsonAsync($"/api/maintenance/{requestId}/attachments", staff);
        var items = list.EnumerateArray().ToArray();
        Assert.Single(items);
        Assert.Equal(attachmentId, items[0].GetProperty("id").GetInt32());
        // Metadata listings must not carry the stored bytes.
        Assert.False(items[0].TryGetProperty("content", out _));

        using (var download = await SendAsync(
            HttpMethod.Get,
            $"/api/maintenance/{requestId}/attachments/{attachmentId}",
            staff))
        {
            Assert.Equal(HttpStatusCode.OK, download.StatusCode);
            Assert.Equal("image/png", download.Content.Headers.ContentType?.MediaType);
            Assert.Equal(PngBytes, await download.Content.ReadAsByteArrayAsync(CancellationToken));
        }

        // A second type is accepted too, again ignoring the declared header.
        var webp = await UploadAttachmentAsync(
            $"/api/maintenance/{requestId}/attachments",
            staff,
            WebpBytes,
            fileName: "photo.webp",
            declaredContentType: "image/gif");
        Assert.Equal("image/webp", webp.GetProperty("contentType").GetString());

        using (var delete = await SendAsync(
            HttpMethod.Delete,
            $"/api/maintenance/{requestId}/attachments/{attachmentId}",
            staff))
        {
            Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
        }

        using (var gone = await SendAsync(
            HttpMethod.Get,
            $"/api/maintenance/{requestId}/attachments/{attachmentId}",
            staff))
        {
            Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
        }

        var afterDelete = await GetJsonAsync($"/api/maintenance/{requestId}/attachments", staff);
        Assert.Single(afterDelete.EnumerateArray());

        // Deleting the request itself stays admin-only even for Staff.
        using var requestDelete = await SendAsync(
            HttpMethod.Delete, $"/api/maintenance/{requestId}", staff);
        Assert.Equal(HttpStatusCode.Forbidden, requestDelete.StatusCode);
    }

    [Fact]
    public async Task UploadRejectsUnsupportedEmptyAndOversizedContent()
    {
        var admin = await LoginAsAdminAsync();
        var propertyId = await CreatePropertyAsync(admin);
        var unitId = await CreateUnitAsync(admin, propertyId);
        var requestId = await CreateMaintenanceRequestAsync(admin, propertyId, unitId);
        var path = $"/api/maintenance/{requestId}/attachments";

        using (var unsupported = await UploadAttachmentRawAsync(
            path, admin, "not an image"u8.ToArray(), "notes.txt", "image/png"))
        {
            Assert.Equal(HttpStatusCode.BadRequest, unsupported.StatusCode);
        }

        using (var empty = await UploadAttachmentRawAsync(
            path, admin, [], "empty.png", "image/png"))
        {
            Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);
            Assert.Contains("photo file", await empty.Content.ReadAsStringAsync(CancellationToken));
        }

        using (var oversized = await UploadAttachmentRawAsync(
            path, admin, OversizedPng, "huge.png", "image/png"))
        {
            Assert.Equal(HttpStatusCode.BadRequest, oversized.StatusCode);
        }

        var list = await GetJsonAsync(path, admin);
        Assert.Empty(list.EnumerateArray());
    }

    [Fact]
    public async Task UploadEnforcesFivePhotoLimit()
    {
        var admin = await LoginAsAdminAsync();
        var propertyId = await CreatePropertyAsync(admin);
        var unitId = await CreateUnitAsync(admin, propertyId);
        var requestId = await CreateMaintenanceRequestAsync(admin, propertyId, unitId);
        var path = $"/api/maintenance/{requestId}/attachments";

        for (var i = 0; i < 5; i++)
        {
            var created = await UploadAttachmentAsync(
                path, admin, PngBytes, fileName: $"photo-{i}.png");
            Assert.True(created.GetProperty("id").GetInt32() > 0);
        }

        using var sixth = await UploadAttachmentRawAsync(
            path, admin, PngBytes, "photo-5.png", "image/png");
        Assert.Equal(HttpStatusCode.BadRequest, sixth.StatusCode);
        Assert.Contains(
            "at most 5 photos", await sixth.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task LongFileNamesAreTruncated()
    {
        var admin = await LoginAsAdminAsync();
        var propertyId = await CreatePropertyAsync(admin);
        var unitId = await CreateUnitAsync(admin, propertyId);
        var requestId = await CreateMaintenanceRequestAsync(admin, propertyId, unitId);

        var longName = $"{new string('a', 240)}.png";
        var created = await UploadAttachmentAsync(
            $"/api/maintenance/{requestId}/attachments", admin, PngBytes, fileName: longName);

        var storedName = created.GetProperty("fileName").GetString()!;
        Assert.Equal(200, storedName.Length);
        Assert.StartsWith(storedName, longName);
    }

    [Fact]
    public async Task MissingMaintenanceRequestReturnsNotFound()
    {
        var admin = await LoginAsAdminAsync();
        const int missingId = 999_999;

        using (var list = await SendAsync(
            HttpMethod.Get, $"/api/maintenance/{missingId}/attachments", admin))
        {
            Assert.Equal(HttpStatusCode.NotFound, list.StatusCode);
        }

        using (var upload = await UploadAttachmentRawAsync(
            $"/api/maintenance/{missingId}/attachments", admin, PngBytes, "photo.png", "image/png"))
        {
            Assert.Equal(HttpStatusCode.NotFound, upload.StatusCode);
        }
    }

    [Fact]
    public async Task TenantOwnershipScopesAttachmentAccess()
    {
        var admin = await LoginAsAdminAsync();
        var propertyId = await CreatePropertyAsync(admin);
        var unitId = await CreateUnitAsync(admin, propertyId);

        var ownerEmail = $"tenant-{Guid.NewGuid():N}@test.local";
        var ownerTenantId = await CreateTenantAsync(admin, ownerEmail);
        var ownerInvitation = await CreateInvitationAsync(admin, ownerTenantId);
        var ownerToken = await AcceptInvitationAsync(ownerInvitation.GetProperty("token").GetString()!);
        await CreateLeaseAsync(admin, unitId, ownerTenantId);

        var otherEmail = $"tenant-{Guid.NewGuid():N}@test.local";
        var otherTenantId = await CreateTenantAsync(admin, otherEmail);
        var otherInvitation = await CreateInvitationAsync(admin, otherTenantId);
        var otherToken = await AcceptInvitationAsync(otherInvitation.GetProperty("token").GetString()!);

        int requestId;
        using (var create = await SendAsync(
            HttpMethod.Post,
            "/api/tenant-portal/maintenance",
            ownerToken,
            new { unitId, title = "Leaking tap", description = "Kitchen tap drips." }))
        {
            Assert.Equal(HttpStatusCode.Created, create.StatusCode);
            requestId = (await ReadJsonAsync(create)).GetProperty("id").GetInt32();
        }

        var ownerPath = $"/api/tenant-portal/maintenance/{requestId}/attachments";
        var created = await UploadAttachmentAsync(ownerPath, ownerToken, PngBytes, fileName: "tap.png");
        var attachmentId = created.GetProperty("id").GetInt32();

        var ownerList = await GetJsonAsync(ownerPath, ownerToken);
        Assert.Single(ownerList.EnumerateArray());

        using (var download = await SendAsync(
            HttpMethod.Get, $"{ownerPath}/{attachmentId}", ownerToken))
        {
            Assert.Equal(HttpStatusCode.OK, download.StatusCode);
            Assert.Equal(PngBytes, await download.Content.ReadAsByteArrayAsync(CancellationToken));
        }

        // Another tenant can neither see nor touch the owner's request.
        using (var otherList = await SendAsync(HttpMethod.Get, ownerPath, otherToken))
        {
            Assert.Equal(HttpStatusCode.Forbidden, otherList.StatusCode);
        }

        using (var otherUpload = await UploadAttachmentRawAsync(
            ownerPath, otherToken, PngBytes, "intruder.png", "image/png"))
        {
            Assert.Equal(HttpStatusCode.Forbidden, otherUpload.StatusCode);
        }

        using (var otherDownload = await SendAsync(
            HttpMethod.Get, $"{ownerPath}/{attachmentId}", otherToken))
        {
            Assert.Equal(HttpStatusCode.Forbidden, otherDownload.StatusCode);
        }

        using (var otherDelete = await SendAsync(
            HttpMethod.Delete, $"{ownerPath}/{attachmentId}", otherToken))
        {
            Assert.Equal(HttpStatusCode.Forbidden, otherDelete.StatusCode);
        }

        // Unknown requests are 404, never another tenant's data.
        const int missingId = 999_999;
        using (var missingList = await SendAsync(
            HttpMethod.Get, $"/api/tenant-portal/maintenance/{missingId}/attachments", ownerToken))
        {
            Assert.Equal(HttpStatusCode.NotFound, missingList.StatusCode);
        }

        using (var missingUpload = await UploadAttachmentRawAsync(
            $"/api/tenant-portal/maintenance/{missingId}/attachments",
            ownerToken, PngBytes, "photo.png", "image/png"))
        {
            Assert.Equal(HttpStatusCode.NotFound, missingUpload.StatusCode);
        }

        using (var ownerDelete = await SendAsync(
            HttpMethod.Delete, $"{ownerPath}/{attachmentId}", ownerToken))
        {
            Assert.Equal(HttpStatusCode.NoContent, ownerDelete.StatusCode);
        }

        var afterDelete = await GetJsonAsync(ownerPath, ownerToken);
        Assert.Empty(afterDelete.EnumerateArray());
    }

    private async Task<string> LoginAsAdminAsync()
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/auth/login",
            token: null,
            new { usernameOrEmail = "admin", password = "Admin@12345" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await ReadJsonAsync(response)).GetProperty("accessToken").GetString()!;
    }

    private async Task<string> CreateStaffTokenAsync()
    {
        const string password = "StaffPassword9!";
        var username = $"staff-{Guid.NewGuid():N}";
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(new User
            {
                Username = username,
                Email = $"{username}@test.local",
                NormalizedUsername = username.ToUpperInvariant(),
                NormalizedEmail = $"{username}@test.local".ToUpperInvariant(),
                PasswordHash = new PasswordHasher().HashPassword(password),
                LegacyPasswordHash = [],
                LegacyPasswordSalt = [],
                Role = RoleType.Staff
            });
            await db.SaveChangesAsync(CancellationToken);
        }

        using var login = await SendAsync(
            HttpMethod.Post,
            "/api/auth/login",
            token: null,
            new { usernameOrEmail = username, password });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        return (await ReadJsonAsync(login)).GetProperty("accessToken").GetString()!;
    }

    private async Task<int> CreatePropertyAsync(string admin)
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/properties",
            admin,
            new
            {
                name = $"Integration Property {Guid.NewGuid():N}",
                addressLine1 = "1 Test Street",
                city = "Test City",
                state = "TS",
                zip = "00000",
                country = "Test"
            });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await ReadJsonAsync(response)).GetProperty("id").GetInt32();
    }

    private async Task<int> CreateUnitAsync(string admin, int propertyId)
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/units",
            admin,
            new
            {
                propertyId,
                unitNumber = $"U-{Guid.NewGuid():N}",
                bedrooms = 2,
                bathrooms = 1,
                rent = 1200m,
                sizeSqFt = 900,
                isOccupied = false
            });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await ReadJsonAsync(response)).GetProperty("id").GetInt32();
    }

    private async Task<int> CreateTenantAsync(string admin, string email)
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/tenants",
            admin,
            new { firstName = "Test", lastName = "Tenant", email, phone = "555-0000" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await ReadJsonAsync(response)).GetProperty("id").GetInt32();
    }

    private async Task CreateLeaseAsync(string admin, int unitId, int tenantId)
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/leases",
            admin,
            new
            {
                unitId,
                tenantId,
                startDateUtc = DateTime.UtcNow.AddMonths(-2),
                endDateUtc = DateTime.UtcNow.AddMonths(2),
                monthlyRent = 1000m,
                securityDeposit = 1000m
            });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    private async Task<JsonElement> CreateInvitationAsync(string admin, int tenantId)
    {
        using var response = await SendAsync(
            HttpMethod.Post, "/api/tenant-invitations", admin, new { tenantId });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await ReadJsonAsync(response);
    }

    private async Task<string> AcceptInvitationAsync(string invitationToken)
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/tenant-invitations/accept",
            token: null,
            new
            {
                token = invitationToken,
                username = $"tenant-{Guid.NewGuid():N}",
                password = "Tenant@12345"
            });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await ReadJsonAsync(response)).GetProperty("accessToken").GetString()!;
    }

    private async Task<int> CreateMaintenanceRequestAsync(string admin, int propertyId, int unitId)
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/maintenance",
            admin,
            new { propertyId, unitId, title = "Leaking tap", description = "Kitchen tap drips." });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await ReadJsonAsync(response)).GetProperty("id").GetInt32();
    }

    private async Task<JsonElement> UploadAttachmentAsync(
        string path,
        string token,
        byte[] content,
        string fileName = "photo.png",
        string declaredContentType = "image/png")
    {
        using var response = await UploadAttachmentRawAsync(
            path, token, content, fileName, declaredContentType);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await ReadJsonAsync(response);
    }

    private async Task<HttpResponseMessage> UploadAttachmentRawAsync(
        string path,
        string token,
        byte[] content,
        string fileName,
        string declaredContentType)
    {
        var file = new ByteArrayContent(content);
        file.Headers.ContentType = new MediaTypeHeaderValue(declaredContentType);
        var form = new MultipartFormDataContent { { file, "file", fileName } };

        var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = form };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var response = await _client.SendAsync(request, CancellationToken);
        return response;
    }

    private async Task<JsonElement> GetJsonAsync(string path, string? token)
    {
        using var response = await SendAsync(HttpMethod.Get, path, token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadJsonAsync(response);
    }

    private async Task<HttpResponseMessage> SendAsync(
        HttpMethod method,
        string path,
        string? token,
        object? body = null)
    {
        var request = new HttpRequestMessage(method, path);
        if (!string.IsNullOrWhiteSpace(token))
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null)
            request.Content = JsonContent.Create(body);

        return await _client.SendAsync(request, CancellationToken);
    }

    private async Task<JsonElement> ReadJsonAsync(HttpResponseMessage response)
    {
        var json = await response.Content.ReadAsStringAsync(CancellationToken);
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }
}
