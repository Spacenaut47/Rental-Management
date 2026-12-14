using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Domain.Entities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace RentalManagement.Tests.Integration;

public sealed class LeaseAgreementIntegrationTests(ApiIntegrationFactory factory)
    : IClassFixture<ApiIntegrationFactory>
{
    private readonly HttpClient _client = factory.CreateClient();
    private CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task CreateDraftFromLease_PopulatesSnapshotAndGeneratesPdf()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);

        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId, new { paymentDueDay = 5 });

        Assert.Equal("Draft", agreement.GetProperty("status").GetString());
        Assert.Equal(1, agreement.GetProperty("version").GetInt32());
        Assert.Equal(ctx.PropertyName, agreement.GetProperty("propertyName").GetString());
        Assert.Equal(ctx.UnitNumber, agreement.GetProperty("unitNumber").GetString());
        Assert.Equal("Test Tenant", agreement.GetProperty("tenantName").GetString());
        Assert.Equal(1250m, agreement.GetProperty("monthlyRent").GetDecimal());
        Assert.Equal(5, agreement.GetProperty("paymentDueDay").GetInt32());
        Assert.Contains("day 5", agreement.GetProperty("termsText").GetString());

        var pdf = await GetPdfAsync($"/api/documents/{agreement.GetProperty("id").GetInt32()}/pdf", admin);
        var text = Encoding.ASCII.GetString(pdf);
        Assert.StartsWith("%PDF", text);
        // The rendered document must carry the persisted agreement ID, not #0.
        Assert.Contains($"Agreement #{agreement.GetProperty("id").GetInt32()}", text);
        Assert.DoesNotContain("Agreement #0", text);
        Assert.Contains("RESIDENTIAL LEASE AGREEMENT", text);
        Assert.Contains("Test Tenant", text);
        Assert.Contains("$1,250.00", text);
        Assert.Contains("Pending tenant signature", text);
    }

    [Fact]
    public async Task DraftEditIssueAndTenantSign_CompletesLifecycle_AndSignedContentIsImmutable()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId);
        var id = agreement.GetProperty("id").GetInt32();

        var updated = await SendAsync(
            HttpMethod.Put,
            $"/api/documents/{id}",
            admin,
            new
            {
                startDateUtc = agreement.GetProperty("startDateUtc").GetString(),
                endDateUtc = agreement.GetProperty("endDateUtc").GetString(),
                monthlyRent = 1300m,
                securityDeposit = 650m,
                paymentDueDay = 7,
                termsText = "Custom terms for this tenancy."
            });
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        var updatedBody = await ReadJsonAsync(updated);
        Assert.Equal(1300m, updatedBody.GetProperty("monthlyRent").GetDecimal());
        Assert.Equal(7, updatedBody.GetProperty("paymentDueDay").GetInt32());

        using var issue = await SendAsync(
            HttpMethod.Post,
            $"/api/documents/{id}/issue",
            admin,
            new { managerSignerName = "Pat Manager" });
        Assert.Equal(HttpStatusCode.OK, issue.StatusCode);
        var issued = await ReadJsonAsync(issue);
        Assert.Equal("PendingSignature", issued.GetProperty("status").GetString());
        Assert.Equal("Pat Manager", issued.GetProperty("managerSignerName").GetString());
        Assert.Equal(JsonValueKind.String, issued.GetProperty("managerSignedAtUtc").ValueKind);
        Assert.True(issued.GetProperty("expiresAtUtc").GetDateTime() > DateTime.UtcNow.AddDays(29));

        // Drafts are no longer editable once issued.
        using var editAfterIssue = await SendAsync(
            HttpMethod.Put,
            $"/api/documents/{id}",
            admin,
            new
            {
                startDateUtc = issued.GetProperty("startDateUtc").GetString(),
                endDateUtc = issued.GetProperty("endDateUtc").GetString(),
                monthlyRent = 1m,
                securityDeposit = 1m,
                paymentDueDay = 1,
                termsText = "Nope"
            });
        Assert.Equal(HttpStatusCode.Conflict, editAfterIssue.StatusCode);

        // Signing requires explicit consent.
        using var noConsent = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-portal/agreements/{id}/sign",
            ctx.TenantToken,
            new { signerName = "Test Tenant", consent = false });
        Assert.Equal(HttpStatusCode.BadRequest, noConsent.StatusCode);

        using var sign = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-portal/agreements/{id}/sign",
            ctx.TenantToken,
            new { signerName = "Test Tenant", consent = true });
        Assert.Equal(HttpStatusCode.OK, sign.StatusCode);
        var signed = await ReadJsonAsync(sign);
        Assert.Equal("Signed", signed.GetProperty("status").GetString());
        Assert.Equal("Test Tenant", signed.GetProperty("tenantSignerName").GetString());
        Assert.Equal(JsonValueKind.String, signed.GetProperty("tenantSignedAtUtc").ValueKind);
        Assert.Equal(JsonValueKind.String, signed.GetProperty("tenantConsentAtUtc").ValueKind);
        Assert.Contains("version 1", signed.GetProperty("tenantConsentText").GetString());
        var signedHash = signed.GetProperty("contentSha256").GetString();

        // A signed agreement cannot be re-signed or edited, and neither
        // attempt changes its content.
        using var resign = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-portal/agreements/{id}/sign",
            ctx.TenantToken,
            new { signerName = "Test Tenant", consent = true });
        Assert.Equal(HttpStatusCode.Conflict, resign.StatusCode);

        var after = await GetJsonAsync($"/api/documents/{id}", admin);
        Assert.Equal(signedHash, after.GetProperty("contentSha256").GetString());

        var pdfText = Encoding.ASCII.GetString(
            await GetPdfAsync($"/api/tenant-portal/agreements/{id}/pdf", ctx.TenantToken));
        Assert.Contains("Signed by: Pat Manager", pdfText);
        Assert.Contains("Signed by: Test Tenant", pdfText);
        Assert.DoesNotContain("Pending tenant signature", pdfText);
    }

    [Fact]
    public async Task TenantCannotAccessAnotherTenantsAgreement()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId);
        var id = agreement.GetProperty("id").GetInt32();
        await IssueAgreementAsync(admin, id);

        var other = await CreateTenantAccountAsync(admin);

        using var get = await SendAsync(HttpMethod.Get, $"/api/tenant-portal/agreements/{id}", other.Token);
        Assert.Equal(HttpStatusCode.NotFound, get.StatusCode);

        using var pdf = await SendAsync(HttpMethod.Get, $"/api/tenant-portal/agreements/{id}/pdf", other.Token);
        Assert.Equal(HttpStatusCode.NotFound, pdf.StatusCode);

        using var sign = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-portal/agreements/{id}/sign",
            other.Token,
            new { signerName = "Other Person", consent = true });
        Assert.Equal(HttpStatusCode.NotFound, sign.StatusCode);

        var mine = await GetJsonAsync("/api/tenant-portal/agreements", other.Token);
        Assert.Equal(0, mine.GetProperty("items").GetArrayLength());
    }

    [Fact]
    public async Task ExpiredPendingAgreement_CannotBeSignedAndListsAsExpired()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId);
        var id = agreement.GetProperty("id").GetInt32();
        await IssueAgreementAsync(admin, id);
        await ExpireAgreementAsync(id);

        using var sign = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-portal/agreements/{id}/sign",
            ctx.TenantToken,
            new { signerName = "Test Tenant", consent = true });
        Assert.Equal(HttpStatusCode.Conflict, sign.StatusCode);

        var fetched = await GetJsonAsync($"/api/documents/{id}", admin);
        Assert.Equal("Expired", fetched.GetProperty("status").GetString());
    }

    [Fact]
    public async Task RenewalCreatesNewVersion_AndPreservesSignedAgreementAndCustomTerms()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        using var createResponse = await SendAsync(
            HttpMethod.Post,
            "/api/documents",
            admin,
            new { leaseId = ctx.LeaseId, termsText = "Custom clause: quiet hours after 22:00." });
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var agreement = await ReadJsonAsync(createResponse);
        var id = agreement.GetProperty("id").GetInt32();
        await IssueAgreementAsync(admin, id);

        using (var sign = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-portal/agreements/{id}/sign",
            ctx.TenantToken,
            new { signerName = "Test Tenant", consent = true }))
        {
            Assert.Equal(HttpStatusCode.OK, sign.StatusCode);
        }
        var signedHash = (await GetJsonAsync($"/api/documents/{id}", admin))
            .GetProperty("contentSha256").GetString();

        using var renew = await SendAsync(
            HttpMethod.Post,
            $"/api/documents/{id}/renew",
            admin,
            new { });
        Assert.Equal(HttpStatusCode.Created, renew.StatusCode);
        var renewed = await ReadJsonAsync(renew);
        Assert.Equal(2, renewed.GetProperty("version").GetInt32());
        Assert.Equal("Draft", renewed.GetProperty("status").GetString());
        Assert.Equal(
            "Custom clause: quiet hours after 22:00.",
            renewed.GetProperty("termsText").GetString());
        Assert.Equal(
            agreement.GetProperty("endDateUtc").GetString(),
            renewed.GetProperty("startDateUtc").GetString());

        var original = await GetJsonAsync($"/api/documents/{id}", admin);
        Assert.Equal("Signed", original.GetProperty("status").GetString());
        Assert.Equal(signedHash, original.GetProperty("contentSha256").GetString());
    }

    [Fact]
    public async Task VoidAgreement_RecordsReasonAndLeavesContentUnchanged()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId);
        var id = agreement.GetProperty("id").GetInt32();
        var hashBefore = agreement.GetProperty("contentSha256").GetString();

        using var voided = await SendAsync(
            HttpMethod.Post,
            $"/api/documents/{id}/void",
            admin,
            new { reason = "Wrong rent amount" });
        Assert.Equal(HttpStatusCode.OK, voided.StatusCode);
        var body = await ReadJsonAsync(voided);
        Assert.Equal("Void", body.GetProperty("status").GetString());
        Assert.Equal("Wrong rent amount", body.GetProperty("voidReason").GetString());
        Assert.Equal(hashBefore, body.GetProperty("contentSha256").GetString());

        using var voidAgain = await SendAsync(
            HttpMethod.Post,
            $"/api/documents/{id}/void",
            admin,
            new { reason = "Again" });
        Assert.Equal(HttpStatusCode.Conflict, voidAgain.StatusCode);
    }

    [Fact]
    public async Task Renewal_RejectedForDraftPendingAndVoidAgreements()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId);
        var id = agreement.GetProperty("id").GetInt32();

        using (var draftRenew = await SendAsync(HttpMethod.Post, $"/api/documents/{id}/renew", admin, new { }))
            Assert.Equal(HttpStatusCode.Conflict, draftRenew.StatusCode);

        await IssueAgreementAsync(admin, id);
        using (var pendingRenew = await SendAsync(HttpMethod.Post, $"/api/documents/{id}/renew", admin, new { }))
            Assert.Equal(HttpStatusCode.Conflict, pendingRenew.StatusCode);

        using (var voided = await SendAsync(
            HttpMethod.Post, $"/api/documents/{id}/void", admin, new { reason = "Superseded" }))
            Assert.Equal(HttpStatusCode.OK, voided.StatusCode);

        using (var voidRenew = await SendAsync(HttpMethod.Post, $"/api/documents/{id}/renew", admin, new { }))
            Assert.Equal(HttpStatusCode.Conflict, voidRenew.StatusCode);
    }

    [Fact]
    public async Task Create_WithPartialDateOverrideProducingInvalidRange_ReturnsBadRequest()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);

        // Only a start override is supplied; resolved against the lease end
        // it must be rejected even though the DTO dates were not both sent.
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/documents",
            admin,
            new { leaseId = ctx.LeaseId, startDateUtc = DateTime.UtcNow.AddYears(2) });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await ReadJsonAsync(response);
        Assert.Contains("Start must be before End", body.GetProperty("detail").GetString());
    }

    [Fact]
    public async Task Signing_AtExpiryBoundary_IsRejected()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId);
        var id = agreement.GetProperty("id").GetInt32();
        await IssueAgreementAsync(admin, id);
        await ExpireAgreementAsync(id, DateTime.UtcNow);

        using var sign = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-portal/agreements/{id}/sign",
            ctx.TenantToken,
            new { signerName = "Test Tenant", consent = true });

        Assert.Equal(HttpStatusCode.Conflict, sign.StatusCode);
        var fetched = await GetJsonAsync($"/api/documents/{id}", admin);
        Assert.Equal("Expired", fetched.GetProperty("status").GetString());
    }

    [Fact]
    public async Task ConcurrentSigning_ExactlyOneSucceeds()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId);
        var id = agreement.GetProperty("id").GetInt32();
        await IssueAgreementAsync(admin, id);

        var responses = await Task.WhenAll(
            SendAsync(HttpMethod.Post, $"/api/tenant-portal/agreements/{id}/sign", ctx.TenantToken,
                new { signerName = "Test Tenant", consent = true }),
            SendAsync(HttpMethod.Post, $"/api/tenant-portal/agreements/{id}/sign", ctx.TenantToken,
                new { signerName = "Test Tenant", consent = true }));

        try
        {
            var statuses = responses.Select(r => r.StatusCode).OrderBy(s => s).ToArray();
            Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], statuses);
        }
        finally
        {
            foreach (var response in responses)
                response.Dispose();
        }

        var fetched = await GetJsonAsync($"/api/documents/{id}", admin);
        Assert.Equal("Signed", fetched.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Create_WithUnsupportedPdfCharacters_ReturnsBadRequest()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);

        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/documents",
            admin,
            new { leaseId = ctx.LeaseId, termsText = "Terms with \u6d4b\u8bd5 characters." });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task ListingSupportsStatusPropertyAndSearchFilters()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId);
        var id = agreement.GetProperty("id").GetInt32();

        var byStatus = await GetJsonAsync("/api/documents?status=Draft&page=1&pageSize=100", admin);
        Assert.Contains(byStatus.GetProperty("items").EnumerateArray(), a => a.GetProperty("id").GetInt32() == id);

        var byProperty = await GetJsonAsync($"/api/documents?propertyId={ctx.PropertyId}&page=1&pageSize=100", admin);
        Assert.Contains(byProperty.GetProperty("items").EnumerateArray(), a => a.GetProperty("id").GetInt32() == id);

        var bySearch = await GetJsonAsync($"/api/documents?search={Uri.EscapeDataString(ctx.Email)}&page=1&pageSize=100", admin);
        Assert.Contains(bySearch.GetProperty("items").EnumerateArray(), a => a.GetProperty("id").GetInt32() == id);

        var noneByStatus = await GetJsonAsync("/api/documents?status=Signed&page=1&pageSize=100", admin);
        Assert.DoesNotContain(noneByStatus.GetProperty("items").EnumerateArray(), a => a.GetProperty("id").GetInt32() == id);
    }

    private sealed record LeaseFixture(
        int PropertyId,
        string PropertyName,
        string UnitNumber,
        int LeaseId,
        string Email,
        string TenantToken);

    private async Task<LeaseFixture> CreateLeaseFixtureAsync(string admin)
    {
        var propertyName = $"Doc Property {Guid.NewGuid():N}";
        using var propertyResponse = await SendAsync(
            HttpMethod.Post,
            "/api/properties",
            admin,
            new
            {
                name = propertyName,
                addressLine1 = "9 Document Drive",
                city = "Test City",
                state = "TS",
                zip = "00000",
                country = "Test"
            });
        Assert.Equal(HttpStatusCode.Created, propertyResponse.StatusCode);
        var propertyId = (await ReadJsonAsync(propertyResponse)).GetProperty("id").GetInt32();

        var unitNumber = $"U-{Guid.NewGuid():N}";
        using var unitResponse = await SendAsync(
            HttpMethod.Post,
            "/api/units",
            admin,
            new
            {
                propertyId,
                unitNumber,
                bedrooms = 2,
                bathrooms = 1,
                rent = 1250m,
                sizeSqFt = 900,
                isOccupied = false
            });
        Assert.Equal(HttpStatusCode.Created, unitResponse.StatusCode);
        var unitId = (await ReadJsonAsync(unitResponse)).GetProperty("id").GetInt32();

        var (tenantId, tenantToken, email) = await CreateTenantAccountAsync(admin);

        using var leaseResponse = await SendAsync(
            HttpMethod.Post,
            "/api/leases",
            admin,
            new
            {
                unitId,
                tenantId,
                startDateUtc = DateTime.UtcNow.AddMonths(-1),
                endDateUtc = DateTime.UtcNow.AddMonths(11),
                monthlyRent = 1250m,
                securityDeposit = 625m
            });
        Assert.Equal(HttpStatusCode.Created, leaseResponse.StatusCode);
        var leaseId = (await ReadJsonAsync(leaseResponse)).GetProperty("id").GetInt32();

        return new LeaseFixture(propertyId, propertyName, unitNumber, leaseId, email, tenantToken);
    }

    [Fact]
    public async Task IssueAgreement_RejectsOverlongManagerSignerName()
    {
        var admin = await LoginAsAdminAsync();
        var ctx = await CreateLeaseFixtureAsync(admin);
        var agreement = await CreateAgreementAsync(admin, ctx.LeaseId);
        var id = agreement.GetProperty("id").GetInt32();

        using var response = await SendAsync(
            HttpMethod.Post,
            $"/api/documents/{id}/issue",
            admin,
            new { managerSignerName = new string('M', 101) });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    private async Task<(int TenantId, string Token, string Email)> CreateTenantAccountAsync(string admin)
    {
        var email = $"tenant-{Guid.NewGuid():N}@test.local";
        using var tenantResponse = await SendAsync(
            HttpMethod.Post,
            "/api/tenants",
            admin,
            new { firstName = "Test", lastName = "Tenant", email, phone = "555-0000" });
        Assert.Equal(HttpStatusCode.Created, tenantResponse.StatusCode);
        var tenantId = (await ReadJsonAsync(tenantResponse)).GetProperty("id").GetInt32();

        using var invitationResponse = await SendAsync(
            HttpMethod.Post, "/api/tenant-invitations", admin, new { tenantId });
        Assert.Equal(HttpStatusCode.Created, invitationResponse.StatusCode);
        var invitationToken = (await ReadJsonAsync(invitationResponse)).GetProperty("token").GetString()!;

        using var acceptResponse = await SendAsync(
            HttpMethod.Post,
            "/api/tenant-invitations/accept",
            token: null,
            new
            {
                token = invitationToken,
                username = $"tenant-{Guid.NewGuid():N}",
                password = "Tenant@12345"
            });
        Assert.Equal(HttpStatusCode.OK, acceptResponse.StatusCode);
        var token = (await ReadJsonAsync(acceptResponse)).GetProperty("accessToken").GetString()!;

        return (tenantId, token, email);
    }

    private async Task<JsonElement> CreateAgreementAsync(string admin, int leaseId, object? overrides = null)
    {
        var body = overrides ?? new { };
        // Merge leaseId with any overrides by sending a dedicated shape.
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/documents",
            admin,
            overrides is null ? new { leaseId } : MergeLeaseId(leaseId, overrides));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await ReadJsonAsync(response);
    }

    private static object MergeLeaseId(int leaseId, object overrides)
    {
        // Overrides used by tests only carry paymentDueDay.
        var json = JsonSerializer.Serialize(overrides);
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var paymentDueDay = root.TryGetProperty("paymentDueDay", out var dueDay) ? dueDay.GetInt32() : (int?)null;
        return new { leaseId, paymentDueDay };
    }

    private async Task IssueAgreementAsync(string admin, int id)
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            $"/api/documents/{id}/issue",
            admin,
            new { managerSignerName = "Pat Manager" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private async Task ExpireAgreementAsync(int id, DateTime? expiresAtUtc = null)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var agreement = await db.LeaseAgreements.SingleAsync(a => a.Id == id, CancellationToken);
        agreement.ExpiresAtUtc = expiresAtUtc ?? DateTime.UtcNow.AddHours(-1);
        await db.SaveChangesAsync(CancellationToken);
    }

    private async Task<byte[]> GetPdfAsync(string path, string token)
    {
        using var response = await SendAsync(HttpMethod.Get, path, token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/pdf", response.Content.Headers.ContentType?.MediaType);
        return await response.Content.ReadAsByteArrayAsync(CancellationToken);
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
