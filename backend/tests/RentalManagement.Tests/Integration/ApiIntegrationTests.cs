using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Contracts;
using RentalManagement.Infrastructure.Security;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace RentalManagement.Tests.Integration;

public sealed class ApiIntegrationFactory : WebApplicationFactory<Program>
{
    private readonly string _databasePath = Path.Combine(
        Path.GetTempPath(),
        $"rental-management-integration-{Guid.NewGuid():N}.db");
    private readonly string _logsDatabasePath = Path.Combine(
        Path.GetTempPath(),
        $"rental-management-integration-logs-{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, configuration) =>
        {
            configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = $"Data Source={_databasePath};Pooling=False",
                ["Serilog:WriteTo:1:Args:sqliteDbPath"] = _logsDatabasePath,
                ["Jwt:Issuer"] = "RentalManagement.IntegrationTests",
                ["Jwt:Audience"] = "RentalManagement.IntegrationTests",
                ["Jwt:Key"] = "integration-test-signing-key-with-at-least-32-characters",
                ["Jwt:AccessTokenMinutes"] = "60",
                ["RateLimiting:LoginPermitsPerMinute"] = "100",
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
        if (disposing)
        {
            SqliteConnection.ClearAllPools();
            var databasePaths = new[]
            {
                _databasePath,
                _logsDatabasePath,
                $"{_logsDatabasePath}-shm",
                $"{_logsDatabasePath}-wal"
            };

            foreach (var path in databasePaths)
            {
                // The Serilog SQLite sink may still be flushing during
                // shutdown; retry briefly instead of failing class cleanup
                // when Windows reports the file as locked.
                for (var attempt = 0; attempt < 20 && File.Exists(path); attempt++)
                {
                    try
                    {
                        File.Delete(path);
                    }
                    catch (IOException)
                    {
                        Thread.Sleep(50);
                    }
                    catch (UnauthorizedAccessException)
                    {
                        Thread.Sleep(50);
                    }
                }
            }
        }
    }
}

public sealed class ApiIntegrationTests(ApiIntegrationFactory factory)
    : IClassFixture<ApiIntegrationFactory>
{
    private readonly HttpClient _client = factory.CreateClient();
    private CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private async Task<string> LoginAsAdmin()
    {
        var login = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            usernameOrEmail = "admin",
            password = "Admin@12345",
        }, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        using var loginBody = JsonDocument.Parse(await login.Content.ReadAsStringAsync(CancellationToken));
        var token = loginBody.RootElement.GetProperty("accessToken").GetString();
        Assert.False(string.IsNullOrWhiteSpace(token));
        return token!;
    }

    private static HttpRequestMessage AuthenticatedRequest(
        HttpMethod method,
        string path,
        string token,
        object? body = null)
    {
        var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        return request;
    }

    [Fact]
    public async Task StartupAppliesSqliteMigrationsAndSeedsAdmin()
    {
        var token = await LoginAsAdmin();

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/properties");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var properties = await _client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, properties.StatusCode);
    }

    [Fact]
    public async Task LoggingHealthEndpointReportsDatabaseStatus()
    {
        using var response = await _client.GetAsync("/health/logging", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(CancellationToken));
        Assert.Equal("Healthy", body.RootElement.GetProperty("status").GetString());

        // /health is an alias with identical semantics for generic probes.
        using var aliasResponse = await _client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, aliasResponse.StatusCode);
        using var aliasBody = JsonDocument.Parse(await aliasResponse.Content.ReadAsStringAsync(CancellationToken));
        Assert.Equal("Healthy", aliasBody.RootElement.GetProperty("status").GetString());
        Assert.True(aliasBody.RootElement.GetProperty("checks").GetArrayLength() >= 2);
        Assert.Equal("nosniff", aliasResponse.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", aliasResponse.Headers.GetValues("X-Frame-Options").Single());
        Assert.Equal("strict-origin-when-cross-origin", aliasResponse.Headers.GetValues("Referrer-Policy").Single());
    }

    [Fact]
    public async Task ResponsesAreCompressed_WhenClientAcceptsEncoding()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/openapi/v1.json");
        request.Headers.AcceptEncoding.Add(new StringWithQualityHeaderValue("gzip"));

        using var response = await _client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("gzip", response.Content.Headers.ContentEncoding);

        // The test client does not auto-decompress; unwrap the gzip stream
        // and confirm the payload is still the OpenAPI document.
        await using var responseStream = await response.Content.ReadAsStreamAsync(CancellationToken);
        await using var gzip = new GZipStream(responseStream, CompressionMode.Decompress);
        using var decompressed = new MemoryStream();
        await gzip.CopyToAsync(decompressed, CancellationToken);
        using var body = JsonDocument.Parse(decompressed.ToArray());
        Assert.True(body.RootElement.TryGetProperty("openapi", out _));
    }

    [Fact]
    public async Task ClientLogsEndpointAcceptsAnonymousBatches()
    {
        using var response = await _client.PostAsJsonAsync("/api/client-logs", new
        {
            entries = new[]
            {
                new
                {
                    level = "info",
                    message = "Frontend started",
                    timestampUtc = DateTimeOffset.UtcNow
                }
            }
        }, CancellationToken);

        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
    }

    [Fact]
    public async Task ClientLogsEndpointRejectsUnknownLevels()
    {
        using var response = await _client.PostAsJsonAsync("/api/client-logs", new
        {
            entries = new[]
            {
                new
                {
                    level = "fatal",
                    message = "Invalid level",
                    timestampUtc = DateTimeOffset.UtcNow
                }
            }
        }, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task SuccessfulLegacyLoginUpgradesAndClearsThePbkdf2Hash()
    {
        const string password = "LegacyPassword9!";
        var username = $"legacy-{Guid.NewGuid():N}";
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(
            password,
            salt,
            100_000,
            HashAlgorithmName.SHA256,
            32);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(new User
            {
                Username = username,
                Email = $"{username}@test.local",
                NormalizedUsername = username.ToUpperInvariant(),
                NormalizedEmail = $"{username}@test.local".ToUpperInvariant(),
                PasswordHash = string.Empty,
                LegacyPasswordHash = hash,
                LegacyPasswordSalt = salt,
                Role = RoleType.Tenant
            });
            await db.SaveChangesAsync(CancellationToken);
        }

        using var invalidLogin = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            usernameOrEmail = username,
            password = "WrongPassword9!"
        }, CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, invalidLogin.StatusCode);

        using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var unchangedUser = await db.Users.SingleAsync(
                user => user.NormalizedUsername == username.ToUpperInvariant(),
                CancellationToken);
            Assert.Equal(hash, unchangedUser.LegacyPasswordHash);
            Assert.Equal(salt, unchangedUser.LegacyPasswordSalt);
        }

        using var validLogin = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            usernameOrEmail = username,
            password
        }, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, validLogin.StatusCode);

        using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var upgradedUser = await db.Users.SingleAsync(
                user => user.NormalizedUsername == username.ToUpperInvariant(),
                CancellationToken);
            Assert.StartsWith("$argon2id$", upgradedUser.PasswordHash);
            Assert.Empty(upgradedUser.LegacyPasswordHash);
            Assert.Empty(upgradedUser.LegacyPasswordSalt);
            Assert.True(new PasswordHasher().VerifyPassword(password, upgradedUser.PasswordHash));
        }
    }

    [Fact]
    public async Task StaffCannotReachAuditExportThroughPaddedEntityRoute()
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

        using var login = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            usernameOrEmail = username,
            password
        }, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        using var loginBody = JsonDocument.Parse(await login.Content.ReadAsStringAsync(CancellationToken));
        var staffToken = loginBody.RootElement.GetProperty("accessToken").GetString()!;

        foreach (var path in new[] { "/api/exports/audit", "/api/exports/%20audit", "/api/exports/audit%20" })
        {
            using var request = AuthenticatedRequest(HttpMethod.Get, path, staffToken);
            using var response = await _client.SendAsync(request, CancellationToken);
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        var adminToken = await LoginAsAdmin();
        using var adminRequest = AuthenticatedRequest(HttpMethod.Get, "/api/exports/audit", adminToken);
        using var adminResponse = await _client.SendAsync(adminRequest, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, adminResponse.StatusCode);
    }

    [Fact]
    public async Task AnonymousRequestsCannotReadStaffCollections()
    {
        foreach (var path in new[] { "/api/properties", "/api/tenants", "/api/admin/audit" })
        {
            using var response = await _client.GetAsync(path, CancellationToken);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }
    }

    [Fact]
    public async Task PublicRegistrationIsDisabledAndCannotCreateUnlinkedTenantAccounts()
    {
        var username = $"tenant-{Guid.NewGuid():N}";
        using var registration = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            username,
            email = $"{username}@test.local",
            password = "Tenant@12345",
        }, CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, registration.StatusCode);
    }

    [Fact]
    public async Task AdminCanCreateReadUpdateAndDeletePropertyUsingSqlite()
    {
        var token = await LoginAsAdmin();
        var name = $"Integration Property {Guid.NewGuid():N}";
        using var createRequest = AuthenticatedRequest(
            HttpMethod.Post,
            "/api/properties",
            token,
            new
            {
                name,
                addressLine1 = "1 Test Street",
                city = "Test City",
                state = "TS",
                zip = "00000",
                country = "Test",
            });
        using var created = await _client.SendAsync(createRequest, CancellationToken);

        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        using var createdBody = JsonDocument.Parse(await created.Content.ReadAsStringAsync(CancellationToken));
        var id = createdBody.RootElement.GetProperty("id").GetInt32();

        using var getRequest = AuthenticatedRequest(HttpMethod.Get, $"/api/properties/{id}", token);
        using var fetched = await _client.SendAsync(getRequest, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, fetched.StatusCode);
        using var fetchedBody = JsonDocument.Parse(await fetched.Content.ReadAsStringAsync(CancellationToken));
        Assert.Equal(name, fetchedBody.RootElement.GetProperty("name").GetString());

        var updatedName = $"{name} Updated";
        using var updateRequest = AuthenticatedRequest(
            HttpMethod.Put,
            $"/api/properties/{id}",
            token,
            new
            {
                name = updatedName,
                addressLine1 = "2 Test Street",
                city = "Updated City",
                state = "UT",
                zip = "11111",
                country = "Test",
            });
        using var updated = await _client.SendAsync(updateRequest, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        using var updatedBody = JsonDocument.Parse(await updated.Content.ReadAsStringAsync(CancellationToken));
        Assert.Equal(updatedName, updatedBody.RootElement.GetProperty("name").GetString());

        using var deleteRequest = AuthenticatedRequest(HttpMethod.Delete, $"/api/properties/{id}", token);
        using var deleted = await _client.SendAsync(deleteRequest, CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);

        using var missingRequest = AuthenticatedRequest(HttpMethod.Get, $"/api/properties/{id}", token);
        using var missing = await _client.SendAsync(missingRequest, CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }
}
