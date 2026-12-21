using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using RentalManagement.Application.Contracts;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Security;
using Xunit;

namespace RentalManagement.Tests.Integration;

public sealed class AuthRefreshCookieIntegrationTests(ApiIntegrationFactory factory)
    : IClassFixture<ApiIntegrationFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private static string GenerateCredential()
        => $"{Convert.ToBase64String(RandomNumberGenerator.GetBytes(16))}!Aa1";

    private static async Task<(string Username, string Email, string Credential)> SeedUserAsync(
        IServiceProvider services,
        RoleType role = RoleType.Manager)
    {
        var credential = GenerateCredential();
        var username = $"authv3-{Guid.NewGuid():N}";
        var email = $"{username}@test.local";

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(new User
        {
            Username = username,
            Email = email,
            NormalizedUsername = username.ToUpperInvariant(),
            NormalizedEmail = email.ToUpperInvariant(),
            PasswordHash = new PasswordHasher().HashPassword(credential),
            LegacyPasswordHash = [],
            LegacyPasswordSalt = [],
            Role = role
        });
        await db.SaveChangesAsync(CancellationToken);
        return (username, email, credential);
    }

    private static string ExtractCookieValue(HttpResponseMessage response, string cookieName)
    {
        response.Headers.TryGetValues("Set-Cookie", out var setCookies).Should().BeTrue();
        var header = setCookies!.Single(c => c.StartsWith($"{cookieName}=", StringComparison.Ordinal));
        var valueSegment = header.Split(';')[0];
        return valueSegment[(cookieName.Length + 1)..];
    }

    private static string GetSetCookieHeader(HttpResponseMessage response, string cookieName)
    {
        response.Headers.TryGetValues("Set-Cookie", out var setCookies).Should().BeTrue();
        return setCookies!.Single(c => c.StartsWith($"{cookieName}=", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Login_SetsHttpOnlySameSiteLaxCookie_AndRefreshRotatesIt()
    {
        var (username, _, credential) = await SeedUserAsync(factory.Services);
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            HandleCookies = false
        });

        using var loginResponse = await client.PostAsJsonAsync("/api/auth/login", new
        {
            usernameOrEmail = username,
            password = credential
        }, CancellationToken);

        loginResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var loginCookieHeader = GetSetCookieHeader(loginResponse, "rm_refresh_token");
        loginCookieHeader.Should().ContainEquivalentOf("httponly");
        loginCookieHeader.Should().ContainEquivalentOf("samesite=lax");
        loginCookieHeader.Should().ContainEquivalentOf("secure");
        loginCookieHeader.Should().Contain("path=/api/auth");

        var initialRefreshToken = ExtractCookieValue(loginResponse, "rm_refresh_token");
        initialRefreshToken.Should().NotBeNullOrWhiteSpace();

        using var refreshRequest = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh");
        refreshRequest.Headers.Add("Cookie", $"rm_refresh_token={initialRefreshToken}");
        using var refreshResponse = await client.SendAsync(refreshRequest, CancellationToken);

        refreshResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var rotatedRefreshToken = ExtractCookieValue(refreshResponse, "rm_refresh_token");
        rotatedRefreshToken.Should().NotBe(initialRefreshToken);

        using var refreshBody = JsonDocument.Parse(
            await refreshResponse.Content.ReadAsStringAsync(CancellationToken));
        var newAccessToken = refreshBody.RootElement.GetProperty("accessToken").GetString();
        newAccessToken.Should().NotBeNullOrWhiteSpace();

        using var meRequest = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
        meRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", newAccessToken);
        using var meResponse = await client.SendAsync(meRequest, CancellationToken);
        meResponse.StatusCode.Should().Be(HttpStatusCode.OK);

        // Replaying the already-rotated cookie triggers reuse detection and invalidates
        // both the replayed token and the newly rotated token.
        using var replayRequest = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh");
        replayRequest.Headers.Add("Cookie", $"rm_refresh_token={initialRefreshToken}");
        using var replayResponse = await client.SendAsync(replayRequest, CancellationToken);
        replayResponse.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        using var descendantRequest = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh");
        descendantRequest.Headers.Add("Cookie", $"rm_refresh_token={rotatedRefreshToken}");
        using var descendantResponse = await client.SendAsync(descendantRequest, CancellationToken);
        descendantResponse.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Logout_RevokesRefreshToken_AndClearsCookie()
    {
        var (username, _, credential) = await SeedUserAsync(factory.Services);
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            HandleCookies = false
        });

        using var loginResponse = await client.PostAsJsonAsync("/api/auth/login", new
        {
            usernameOrEmail = username,
            password = credential
        }, CancellationToken);
        loginResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var refreshToken = ExtractCookieValue(loginResponse, "rm_refresh_token");

        using var logoutRequest = new HttpRequestMessage(HttpMethod.Post, "/api/auth/logout");
        logoutRequest.Headers.Add("Cookie", $"rm_refresh_token={refreshToken}");
        using var logoutResponse = await client.SendAsync(logoutRequest, CancellationToken);

        logoutResponse.StatusCode.Should().Be(HttpStatusCode.NoContent);
        var clearedHeader = GetSetCookieHeader(logoutResponse, "rm_refresh_token");
        clearedHeader.Should().Contain("rm_refresh_token=;");

        using var refreshAfterLogout = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh");
        refreshAfterLogout.Headers.Add("Cookie", $"rm_refresh_token={refreshToken}");
        using var refreshResponse = await client.SendAsync(refreshAfterLogout, CancellationToken);
        refreshResponse.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task PasswordReset_RevokesActiveRefreshTokens()
    {
        var (username, email, credential) = await SeedUserAsync(factory.Services);
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            HandleCookies = false
        });

        using var loginResponse = await client.PostAsJsonAsync("/api/auth/login", new
        {
            usernameOrEmail = username,
            password = credential
        }, CancellationToken);
        loginResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var refreshToken = ExtractCookieValue(loginResponse, "rm_refresh_token");

        using var forgotResponse = await client.PostAsJsonAsync("/api/auth/forgot-password", new
        {
            emailOrUsername = email
        }, CancellationToken);
        forgotResponse.StatusCode.Should().Be(HttpStatusCode.Accepted);

        var resetEmail = CapturingEmailSender.Messages.Last(m =>
            string.Equals(m.To, email, StringComparison.OrdinalIgnoreCase));
        var tokenIndex = resetEmail.Body.IndexOf("token=", StringComparison.Ordinal);
        tokenIndex.Should().BeGreaterThanOrEqualTo(0);
        var resetToken = Uri.UnescapeDataString(
            resetEmail.Body[(tokenIndex + "token=".Length)..].Split('\r', '\n', ' ')[0]);

        using var resetResponse = await client.PostAsJsonAsync("/api/auth/reset-password", new
        {
            token = resetToken,
            newPassword = GenerateCredential()
        }, CancellationToken);
        resetResponse.StatusCode.Should().Be(HttpStatusCode.NoContent);

        using var refreshRequest = new HttpRequestMessage(HttpMethod.Post, "/api/auth/refresh");
        refreshRequest.Headers.Add("Cookie", $"rm_refresh_token={refreshToken}");
        using var refreshResponse = await client.SendAsync(refreshRequest, CancellationToken);
        refreshResponse.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task ProductionEnvironment_SetsSecureFlagOnRefreshCookie()
    {
        await using var prodFactory = new ProductionCookieFactory();
        var (username, _, credential) = await SeedUserAsync(prodFactory.Services);
        using var client = prodFactory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
            HandleCookies = false
        });

        using var loginResponse = await client.PostAsJsonAsync("/api/auth/login", new
        {
            usernameOrEmail = username,
            password = credential
        }, CancellationToken);

        loginResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var cookieHeader = GetSetCookieHeader(loginResponse, "rm_refresh_token");
        cookieHeader.Should().ContainEquivalentOf("httponly");
        cookieHeader.Should().ContainEquivalentOf("samesite=lax");
        cookieHeader.Should().ContainEquivalentOf("secure");
    }

    private sealed class ProductionCookieFactory : WebApplicationFactory<Program>
    {
        private readonly string _databasePath = Path.Combine(
            Path.GetTempPath(),
            $"rental-auth-prod-{Guid.NewGuid():N}.db");
        private readonly string _logsDatabasePath = Path.Combine(
            Path.GetTempPath(),
            $"rental-auth-prod-logs-{Guid.NewGuid():N}.db");

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            var jwtKey = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            builder.UseEnvironment("Production");
            builder.UseSetting("Jwt:Key", jwtKey);
            builder.ConfigureAppConfiguration((_, configuration) =>
            {
                configuration.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:DefaultConnection"] = $"Data Source={_databasePath};Pooling=False",
                    ["Serilog:WriteTo:1:Args:sqliteDbPath"] = _logsDatabasePath,
                    ["Jwt:Issuer"] = "RentalManagement.ProdCookieTest",
                    ["Jwt:Audience"] = "RentalManagement.ProdCookieTest",
                    ["Jwt:Key"] = jwtKey,
                    ["Jwt:AccessTokenMinutes"] = "15",
                    ["Jwt:RefreshTokenDays"] = "7",
                    ["HttpsRedirection:Enabled"] = "false",
                    ["Seed:AdminPassword"] = GenerateCredential(),
                    ["Seed:SampleData"] = "false"
                });
            });
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IEmailSender>();
                services.AddSingleton<IEmailSender, CapturingEmailSender>();
            });
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (!disposing) return;
            SqliteConnection.ClearAllPools();
            foreach (var path in new[] { _databasePath, _logsDatabasePath, $"{_logsDatabasePath}-shm", $"{_logsDatabasePath}-wal" })
            {
                for (var attempt = 0; attempt < 20 && File.Exists(path); attempt++)
                {
                    try { File.Delete(path); } catch (IOException) { Thread.Sleep(50); } catch (UnauthorizedAccessException) { Thread.Sleep(50); }
                }
            }
        }
    }
}
