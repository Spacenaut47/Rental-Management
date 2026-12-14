using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace RentalManagement.Tests.Integration;

public sealed class TenantPortalIntegrationTests(ApiIntegrationFactory factory)
    : IClassFixture<ApiIntegrationFactory>
{
    private readonly HttpClient _client = factory.CreateClient();
    private CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task PublicRegistrationIsDisabled()
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/auth/register",
            token: null,
            new
            {
                username = $"public-{Guid.NewGuid():N}",
                email = $"public-{Guid.NewGuid():N}@test.local",
                password = "Tenant@12345"
            });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task InvitationLifecycleLinksAccountAndScopesPortalData()
    {
        var admin = await LoginAsAdminAsync();
        var propertyId = await CreatePropertyAsync(admin);
        var unitId = await CreateUnitAsync(admin, propertyId);

        var tenantEmail = $"tenant-{Guid.NewGuid():N}@test.local";
        var tenantId = await CreateTenantAsync(admin, tenantEmail);
        await CreateLeaseAsync(admin, unitId, tenantId);

        var invitation = await CreateInvitationAsync(admin, tenantId);
        var invitationToken = invitation.GetProperty("token").GetString();
        Assert.False(string.IsNullOrWhiteSpace(invitationToken));

        var validation = await GetJsonAsync(
            $"/api/tenant-invitations/validate?token={Uri.EscapeDataString(invitationToken!)}",
            token: null);
        Assert.Equal(tenantEmail, validation.GetProperty("email").GetString());

        var tenantToken = await AcceptInvitationAsync(invitationToken!);

        using (var profileResponse = await SendAsync(
            HttpMethod.Get, "/api/tenant-portal/profile", tenantToken))
        {
            Assert.Equal(HttpStatusCode.OK, profileResponse.StatusCode);
            var profile = await ReadJsonAsync(profileResponse);
            Assert.Equal(tenantEmail, profile.GetProperty("email").GetString());
            Assert.Equal(tenantId, profile.GetProperty("tenantId").GetInt32());
        }

        using (var updateResponse = await SendAsync(
            HttpMethod.Put,
            "/api/tenant-portal/profile",
            tenantToken,
            new { phone = "555-0100" }))
        {
            Assert.Equal(HttpStatusCode.OK, updateResponse.StatusCode);
            var profile = await ReadJsonAsync(updateResponse);
            Assert.Equal("555-0100", profile.GetProperty("phone").GetString());
        }

        var leases = await GetJsonAsync("/api/tenant-portal/leases", tenantToken);
        Assert.Equal(JsonValueKind.Array, leases.ValueKind);
        Assert.Single(leases.EnumerateArray());

        var rent = await GetJsonAsync("/api/tenant-portal/rent-summary", tenantToken);
        Assert.Single(rent.EnumerateArray());
        var summary = rent[0];
        Assert.True(summary.GetProperty("isComplete").GetBoolean());
        Assert.True(summary.GetProperty("totalCharged").GetDecimal() > 0m);
        Assert.False(string.IsNullOrWhiteSpace(summary.GetProperty("unitNumber").GetString()));

        using (var maintenanceResponse = await SendAsync(
            HttpMethod.Post,
            "/api/tenant-portal/maintenance",
            tenantToken,
            new
            {
                unitId,
                title = "Leaking tap",
                description = "Kitchen tap drips."
            }))
        {
            Assert.Equal(HttpStatusCode.Created, maintenanceResponse.StatusCode);
        }

        var maintenance = await GetJsonAsync("/api/tenant-portal/maintenance", tenantToken);
        Assert.Single(maintenance.GetProperty("items").EnumerateArray());

        // A second tenant must not see any of the first tenant's data and cannot
        // submit a request against the first tenant's unit.
        var otherEmail = $"tenant-{Guid.NewGuid():N}@test.local";
        var otherTenantId = await CreateTenantAsync(admin, otherEmail);
        var otherInvitation = await CreateInvitationAsync(admin, otherTenantId);
        var otherToken = await AcceptInvitationAsync(
            otherInvitation.GetProperty("token").GetString()!);

        var otherLeases = await GetJsonAsync("/api/tenant-portal/leases", otherToken);
        Assert.Empty(otherLeases.EnumerateArray());

        var otherMaintenance = await GetJsonAsync("/api/tenant-portal/maintenance", otherToken);
        Assert.Empty(otherMaintenance.GetProperty("items").EnumerateArray());

        using (var forgedMaintenance = await SendAsync(
            HttpMethod.Post,
            "/api/tenant-portal/maintenance",
            otherToken,
            new { unitId, title = "Forged request" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, forgedMaintenance.StatusCode);
        }

        using (var staffTenantRead = await SendAsync(
            HttpMethod.Get, $"/api/tenants/{tenantId}", otherToken))
        {
            Assert.Equal(HttpStatusCode.Forbidden, staffTenantRead.StatusCode);
        }

        using (var staffPortalRead = await SendAsync(
            HttpMethod.Get, "/api/tenant-portal/profile", admin))
        {
            Assert.Equal(HttpStatusCode.Forbidden, staffPortalRead.StatusCode);
        }

        // Invitations are single-use.
        using (var replay = await SendAsync(
            HttpMethod.Post,
            "/api/tenant-invitations/accept",
            token: null,
            new
            {
                token = invitationToken,
                username = $"replay-{Guid.NewGuid():N}",
                password = "Tenant@12345"
            }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, replay.StatusCode);
        }

        using (var acceptedValidation = await SendAsync(
            HttpMethod.Get,
            $"/api/tenant-invitations/validate?token={Uri.EscapeDataString(invitationToken!)}",
            token: null))
        {
            Assert.Equal(HttpStatusCode.BadRequest, acceptedValidation.StatusCode);
        }
    }

    [Fact]
    public async Task InvitationCanBeRevokedAndRedelegated()
    {
        var admin = await LoginAsAdminAsync();

        var revokedEmail = $"tenant-{Guid.NewGuid():N}@test.local";
        var revokedTenantId = await CreateTenantAsync(admin, revokedEmail);
        var revokedInvitation = await CreateInvitationAsync(admin, revokedTenantId);
        var revokedId = revokedInvitation.GetProperty("id").GetInt32();
        var revokedToken = revokedInvitation.GetProperty("token").GetString()!;

        using (var revoke = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-invitations/{revokedId}/revoke",
            admin))
        {
            Assert.Equal(HttpStatusCode.NoContent, revoke.StatusCode);
        }

        using (var revokedValidation = await SendAsync(
            HttpMethod.Get,
            $"/api/tenant-invitations/validate?token={Uri.EscapeDataString(revokedToken)}",
            token: null))
        {
            Assert.Equal(HttpStatusCode.BadRequest, revokedValidation.StatusCode);
        }

        var resentEmail = $"tenant-{Guid.NewGuid():N}@test.local";
        var resentTenantId = await CreateTenantAsync(admin, resentEmail);
        var firstInvitation = await CreateInvitationAsync(admin, resentTenantId);
        var firstId = firstInvitation.GetProperty("id").GetInt32();
        var firstToken = firstInvitation.GetProperty("token").GetString()!;

        using var resend = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-invitations/{firstId}/resend",
            admin);
        Assert.Equal(HttpStatusCode.OK, resend.StatusCode);
        var resent = await ReadJsonAsync(resend);
        var secondToken = resent.GetProperty("token").GetString()!;
        Assert.NotEqual(firstToken, secondToken);

        using (var oldValidation = await SendAsync(
            HttpMethod.Get,
            $"/api/tenant-invitations/validate?token={Uri.EscapeDataString(firstToken)}",
            token: null))
        {
            Assert.Equal(HttpStatusCode.BadRequest, oldValidation.StatusCode);
        }

        var currentValidation = await GetJsonAsync(
            $"/api/tenant-invitations/validate?token={Uri.EscapeDataString(secondToken)}",
            token: null);
        Assert.Equal(resentEmail, currentValidation.GetProperty("email").GetString());
    }

    [Fact]
    public async Task PasswordRecoveryDoesNotRevealAccountsAndTokensAreSingleUse()
    {
        var admin = await LoginAsAdminAsync();
        var email = $"tenant-{Guid.NewGuid():N}@test.local";
        var tenantId = await CreateTenantAsync(admin, email);
        var invitation = await CreateInvitationAsync(admin, tenantId);
        await AcceptInvitationAsync(invitation.GetProperty("token").GetString()!);

        CapturingEmailSender.Clear();

        using (var unknown = await SendAsync(
            HttpMethod.Post,
            "/api/auth/forgot-password",
            token: null,
            new { emailOrUsername = $"missing-{Guid.NewGuid():N}@test.local" }))
        {
            Assert.Equal(HttpStatusCode.Accepted, unknown.StatusCode);
        }

        using (var known = await SendAsync(
            HttpMethod.Post,
            "/api/auth/forgot-password",
            token: null,
            new { emailOrUsername = email }))
        {
            Assert.Equal(HttpStatusCode.Accepted, known.StatusCode);
        }

        var message = CapturingEmailSender.Messages
            .LastOrDefault(m => m.To == email);
        Assert.NotNull(message);

        var tokenMatch = Regex.Match(message!.Body, @"token=([^\s]+)");
        Assert.True(tokenMatch.Success);
        var resetToken = Uri.UnescapeDataString(tokenMatch.Groups[1].Value);

        using (var reset = await SendAsync(
            HttpMethod.Post,
            "/api/auth/reset-password",
            token: null,
            new { token = resetToken, newPassword = "NewTenant@12345" }))
        {
            Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        }

        using (var oldLogin = await SendAsync(
            HttpMethod.Post,
            "/api/auth/login",
            token: null,
            new { usernameOrEmail = email, password = "Tenant@12345" }))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, oldLogin.StatusCode);
        }

        using (var newLogin = await SendAsync(
            HttpMethod.Post,
            "/api/auth/login",
            token: null,
            new { usernameOrEmail = email, password = "NewTenant@12345" }))
        {
            Assert.Equal(HttpStatusCode.OK, newLogin.StatusCode);
        }

        using (var replay = await SendAsync(
            HttpMethod.Post,
            "/api/auth/reset-password",
            token: null,
            new { token = resetToken, newPassword = "Replay@12345" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, replay.StatusCode);
        }

        using (var malformed = await SendAsync(
            HttpMethod.Post,
            "/api/auth/reset-password",
            token: null,
            new { token = resetToken, newPassword = "weak" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, malformed.StatusCode);
        }
    }

    [Fact]
    public async Task PasswordResetRevokesExistingAccessTokens()
    {
        var admin = await LoginAsAdminAsync();
        var email = $"tenant-{Guid.NewGuid():N}@test.local";
        var tenantId = await CreateTenantAsync(admin, email);
        var invitation = await CreateInvitationAsync(admin, tenantId);
        var tenantToken = await AcceptInvitationAsync(invitation.GetProperty("token").GetString()!);

        using (var before = await SendAsync(HttpMethod.Get, "/api/tenant-portal/profile", tenantToken))
        {
            Assert.Equal(HttpStatusCode.OK, before.StatusCode);
        }

        CapturingEmailSender.Clear();

        using (var request = await SendAsync(
            HttpMethod.Post,
            "/api/auth/forgot-password",
            token: null,
            new { emailOrUsername = email }))
        {
            Assert.Equal(HttpStatusCode.Accepted, request.StatusCode);
        }

        var message = CapturingEmailSender.Messages.LastOrDefault(m => m.To == email);
        Assert.NotNull(message);

        var tokenMatch = Regex.Match(message!.Body, @"token=([^\s]+)");
        Assert.True(tokenMatch.Success);
        var resetToken = Uri.UnescapeDataString(tokenMatch.Groups[1].Value);

        using (var reset = await SendAsync(
            HttpMethod.Post,
            "/api/auth/reset-password",
            token: null,
            new { token = resetToken, newPassword = "Rotated@12345" }))
        {
            Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        }

        using (var after = await SendAsync(HttpMethod.Get, "/api/tenant-portal/profile", tenantToken))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, after.StatusCode);
        }
    }

    [Fact]
    public async Task DuplicateInvitationCreate_ReturnsConflict_AndKeepsFirstTokenValid()
    {
        var admin = await LoginAsAdminAsync();
        var email = $"tenant-{Guid.NewGuid():N}@test.local";
        var tenantId = await CreateTenantAsync(admin, email);
        var firstInvitation = await CreateInvitationAsync(admin, tenantId);
        var firstToken = firstInvitation.GetProperty("token").GetString()!;

        using var duplicate = await SendAsync(
            HttpMethod.Post,
            "/api/tenant-invitations",
            admin,
            new { tenantId });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        var duplicateBody = await ReadJsonAsync(duplicate);
        Assert.Contains("already pending", duplicateBody.GetProperty("detail").GetString());
        Assert.Contains("Resend", duplicateBody.GetProperty("detail").GetString());

        // The original link is untouched: creation must not revoke it.
        var validation = await GetJsonAsync(
            $"/api/tenant-invitations/validate?token={Uri.EscapeDataString(firstToken)}",
            token: null);
        Assert.Equal(email, validation.GetProperty("email").GetString());
    }

    [Fact]
    public async Task DuplicateEmailAcrossTenantRecords_ReturnsConflict()
    {
        var admin = await LoginAsAdminAsync();
        var email = $"tenant-{Guid.NewGuid():N}@test.local";
        var firstTenantId = await CreateTenantAsync(admin, email);
        await CreateInvitationAsync(admin, firstTenantId);

        // A second tenant record carrying the same email address (seeded
        // directly, bypassing the tenant API's own uniqueness guard) must not
        // bypass the pending-invitation check, which is keyed by normalized
        // email across all tenant records.
        var secondTenantId = await SeedTenantWithEmailAsync(email);

        using var duplicate = await SendAsync(
            HttpMethod.Post,
            "/api/tenant-invitations",
            admin,
            new { tenantId = secondTenantId });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        var duplicateBody = await ReadJsonAsync(duplicate);
        Assert.Contains("already pending", duplicateBody.GetProperty("detail").GetString());
    }

    [Fact]
    public async Task ConcurrentInvitationCreates_OnlyOneSucceeds()
    {
        var admin = await LoginAsAdminAsync();
        var email = $"tenant-{Guid.NewGuid():N}@test.local";
        var tenantId = await CreateTenantAsync(admin, email);

        var responses = await Task.WhenAll(
            SendAsync(HttpMethod.Post, "/api/tenant-invitations", admin, new { tenantId }),
            SendAsync(HttpMethod.Post, "/api/tenant-invitations", admin, new { tenantId }));

        try
        {
            var statuses = responses.Select(r => r.StatusCode).OrderBy(s => s).ToArray();
            Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Conflict], statuses);
        }
        finally
        {
            foreach (var response in responses)
                response.Dispose();
        }

        var list = await GetJsonAsync($"/api/tenant-invitations?tenantId={tenantId}", admin);
        var pending = list.GetProperty("items").EnumerateArray()
            .Count(item => item.GetProperty("status").GetString() == "Pending");
        Assert.Equal(1, pending);
    }

    [Fact]
    public async Task CreateInvitation_AfterRevoke_Succeeds()
    {
        var admin = await LoginAsAdminAsync();
        var tenantId = await CreateTenantAsync(admin, $"tenant-{Guid.NewGuid():N}@test.local");
        var firstInvitation = await CreateInvitationAsync(admin, tenantId);
        var firstId = firstInvitation.GetProperty("id").GetInt32();

        using (var revoke = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-invitations/{firstId}/revoke",
            admin))
        {
            Assert.Equal(HttpStatusCode.NoContent, revoke.StatusCode);
        }

        var secondInvitation = await CreateInvitationAsync(admin, tenantId);
        Assert.NotEqual(
            firstInvitation.GetProperty("token").GetString(),
            secondInvitation.GetProperty("token").GetString());
    }

    [Fact]
    public async Task CreateInvitation_AfterExpiry_Succeeds()
    {
        var admin = await LoginAsAdminAsync();
        var email = $"tenant-{Guid.NewGuid():N}@test.local";
        var tenantId = await CreateTenantAsync(admin, email);
        var firstInvitation = await CreateInvitationAsync(admin, tenantId);
        var firstId = firstInvitation.GetProperty("id").GetInt32();
        var firstToken = firstInvitation.GetProperty("token").GetString()!;

        await ExpireInvitationAsync(firstId);

        var secondInvitation = await CreateInvitationAsync(admin, tenantId);
        var secondToken = secondInvitation.GetProperty("token").GetString()!;
        Assert.NotEqual(firstToken, secondToken);

        using var oldValidation = await SendAsync(
            HttpMethod.Get,
            $"/api/tenant-invitations/validate?token={Uri.EscapeDataString(firstToken)}",
            token: null);
        Assert.Equal(HttpStatusCode.BadRequest, oldValidation.StatusCode);

        var currentValidation = await GetJsonAsync(
            $"/api/tenant-invitations/validate?token={Uri.EscapeDataString(secondToken)}",
            token: null);
        Assert.Equal(email, currentValidation.GetProperty("email").GetString());
    }

    private async Task<int> SeedTenantWithEmailAsync(string email)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        // Tenants.NormalizedEmail has a unique index, so the duplicate record
        // carries the same address (in different case, with surrounding
        // whitespace) under a distinct normalized key — the invitation check
        // must still match it after trim + case normalization.
        var tenant = new Tenant
        {
            FirstName = "Duplicate",
            LastName = "Record",
            Email = $" {email.ToUpperInvariant()} ",
            NormalizedEmail = $"SEEDED-{Guid.NewGuid():N}"
        };
        db.Tenants.Add(tenant);
        await db.SaveChangesAsync(CancellationToken);
        return tenant.Id;
    }

    private async Task ExpireInvitationAsync(int invitationId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var invitation = await db.TenantInvitations.SingleAsync(i => i.Id == invitationId, CancellationToken);
        invitation.ExpiresAtUtc = DateTime.UtcNow.AddHours(-1);
        await db.SaveChangesAsync(CancellationToken);
    }

    [Fact]
    public async Task PortalPaymentsAndMaintenance_SupportOptionalPaging()
    {
        var admin = await LoginAsAdminAsync();
        var propertyId = await CreatePropertyAsync(admin);
        var unitId = await CreateUnitAsync(admin, propertyId);

        var email = $"tenant-{Guid.NewGuid():N}@test.local";
        var tenantId = await CreateTenantAsync(admin, email);
        var invitation = await CreateInvitationAsync(admin, tenantId);
        var tenantToken = await AcceptInvitationAsync(invitation.GetProperty("token").GetString()!);
        await CreateLeaseAsync(admin, unitId, tenantId);

        var leaseList = await GetJsonAsync("/api/leases?unitId=" + unitId, admin);
        var leaseId = leaseList.GetProperty("items")[0].GetProperty("id").GetInt32();

        for (var i = 0; i < 3; i++)
        {
            using var payment = await SendAsync(
                HttpMethod.Post,
                "/api/payments",
                admin,
                new { leaseId, amount = 100m + i, method = 1 });
            Assert.Equal(HttpStatusCode.Created, payment.StatusCode);
        }

        for (var i = 0; i < 2; i++)
        {
            using var request = await SendAsync(
                HttpMethod.Post,
                "/api/tenant-portal/maintenance",
                tenantToken,
                new { unitId, title = $"Paging request {i}", description = "test" });
            Assert.Equal(HttpStatusCode.Created, request.StatusCode);
        }

        // Default (unpaged) calls return the first bounded page plus totals.
        var allPayments = await GetJsonAsync("/api/tenant-portal/payments", tenantToken);
        Assert.Equal(3, allPayments.GetProperty("total").GetInt32());
        Assert.Equal(3, allPayments.GetProperty("items").GetArrayLength());

        var paymentPage1 = await GetJsonAsync("/api/tenant-portal/payments?page=1&pageSize=2", tenantToken);
        var paymentPage2 = await GetJsonAsync("/api/tenant-portal/payments?page=2&pageSize=2", tenantToken);
        Assert.Equal(2, paymentPage1.GetProperty("items").GetArrayLength());
        Assert.Equal(1, paymentPage2.GetProperty("items").GetArrayLength());
        var paymentIds = paymentPage1.GetProperty("items").EnumerateArray()
            .Concat(paymentPage2.GetProperty("items").EnumerateArray())
            .Select(p => p.GetProperty("id").GetInt32()).ToArray();
        Assert.Equal(3, paymentIds.Distinct().Count());

        var allMaintenance = await GetJsonAsync("/api/tenant-portal/maintenance", tenantToken);
        Assert.Equal(2, allMaintenance.GetProperty("items").GetArrayLength());

        var maintenancePage = await GetJsonAsync("/api/tenant-portal/maintenance?page=1&pageSize=1", tenantToken);
        Assert.Equal(1, maintenancePage.GetProperty("items").GetArrayLength());
        Assert.Equal(2, maintenancePage.GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task LeaseToggle_PersistsStoredFlag_ForFutureLease()
    {
        var admin = await LoginAsAdminAsync();
        var propertyId = await CreatePropertyAsync(admin);
        var unitId = await CreateUnitAsync(admin, propertyId);
        var tenantId = await CreateTenantAsync(admin, $"tenant-{Guid.NewGuid():N}@test.local");

        var start = DateTime.UtcNow.AddDays(30);
        var end = start.AddDays(365);

        using var create = await SendAsync(
            HttpMethod.Post,
            "/api/leases",
            admin,
            new
            {
                unitId,
                tenantId,
                startDateUtc = start,
                endDateUtc = end,
                monthlyRent = 1100m,
                securityDeposit = 550m
            });
        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        var created = await ReadJsonAsync(create);
        var leaseId = created.GetProperty("id").GetInt32();

        // Future lease: computed IsActive is false, stored flag starts true.
        Assert.False(created.GetProperty("isActive").GetBoolean());
        Assert.True(created.GetProperty("storedIsActive").GetBoolean());

        async Task<JsonElement> Toggle()
        {
            using var response = await SendAsync(
                HttpMethod.Post,
                $"/api/leases/{leaseId}/toggle-active",
                admin);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return await ReadJsonAsync(response);
        }

        var deactivated = await Toggle();
        Assert.False(deactivated.GetProperty("storedIsActive").GetBoolean());

        var reactivated = await Toggle();
        Assert.True(reactivated.GetProperty("storedIsActive").GetBoolean());
        // Still not "currently active" until the start date arrives.
        Assert.False(reactivated.GetProperty("isActive").GetBoolean());
    }

    private async Task<string> LoginAsAdminAsync()
    {
        using var response = await SendAsync(
            HttpMethod.Post,
            "/api/auth/login",
            token: null,
            new { usernameOrEmail = "admin", password = "Admin@12345" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var body = await ReadJsonAsync(response);
        return body.GetProperty("accessToken").GetString()!;
    }

    [Fact]
    public async Task ResendInvitationAfterTenantEmailChange_RevokesOriginalToken()
    {
        var admin = await LoginAsAdminAsync();
        var oldEmail = $"old-{Guid.NewGuid():N}@test.local";
        var newEmail = $"new-{Guid.NewGuid():N}@test.local";
        var tenantId = await CreateTenantAsync(admin, oldEmail);

        var firstInvite = await CreateInvitationAsync(admin, tenantId);
        var firstId = firstInvite.GetProperty("id").GetInt32();
        var firstToken = firstInvite.GetProperty("token").GetString()!;

        using var updateTenant = await SendAsync(
            HttpMethod.Put,
            $"/api/tenants/{tenantId}",
            admin,
            new { firstName = "Updated", lastName = "Tenant", email = newEmail });
        Assert.Equal(HttpStatusCode.OK, updateTenant.StatusCode);

        using var resend = await SendAsync(
            HttpMethod.Post,
            $"/api/tenant-invitations/{firstId}/resend",
            admin);
        Assert.Equal(HttpStatusCode.OK, resend.StatusCode);
        var resentToken = (await ReadJsonAsync(resend)).GetProperty("token").GetString()!;

        using var validateOld = await SendAsync(
            HttpMethod.Get,
            $"/api/tenant-invitations/validate?token={Uri.EscapeDataString(firstToken)}",
            token: null);
        Assert.Equal(HttpStatusCode.BadRequest, validateOld.StatusCode);

        var tenantToken = await AcceptInvitationAsync(resentToken);
        var profile = await GetJsonAsync("/api/tenant-portal/profile", tenantToken);
        Assert.Equal(newEmail, profile.GetProperty("email").GetString());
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
            new
            {
                firstName = "Test",
                lastName = "Tenant",
                email,
                phone = "555-0000"
            });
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
            HttpMethod.Post,
            "/api/tenant-invitations",
            admin,
            new { tenantId });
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
