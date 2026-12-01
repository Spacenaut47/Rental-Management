using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace backend.Tests.Integration;

public sealed class ApiIntegrationFactory : WebApplicationFactory<Program>
{
    private readonly string _databasePath = Path.Combine(
        Path.GetTempPath(),
        $"rental-management-integration-{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, configuration) =>
        {
            configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = $"Data Source={_databasePath};Pooling=False",
                ["Jwt:Issuer"] = "RentalManagement.IntegrationTests",
                ["Jwt:Audience"] = "RentalManagement.IntegrationTests",
                ["Jwt:Key"] = "integration-test-signing-key-with-at-least-32-characters",
                ["Jwt:AccessTokenMinutes"] = "60",
                ["RateLimiting:LoginPermitsPerMinute"] = "100",
            });
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && File.Exists(_databasePath))
        {
            File.Delete(_databasePath);
        }
    }
}

public sealed class ApiIntegrationTests(ApiIntegrationFactory factory)
    : IClassFixture<ApiIntegrationFactory>
{
    private readonly HttpClient _client = factory.CreateClient();
    private CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task StartupAppliesSqliteMigrationsAndSeedsAdmin()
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

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/properties");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var properties = await _client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, properties.StatusCode);
    }

    [Fact]
    public async Task RegistrationPersistsTenantAndEnforcesManagerAuthorization()
    {
        var username = $"tenant-{Guid.NewGuid():N}";
        var registration = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            username,
            email = $"{username}@test.local",
            password = "Tenant@12345",
        }, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, registration.StatusCode);
        using var registrationBody = JsonDocument.Parse(await registration.Content.ReadAsStringAsync(CancellationToken));
        var token = registrationBody.RootElement.GetProperty("accessToken").GetString();
        Assert.False(string.IsNullOrWhiteSpace(token));
        Assert.Equal(4, registrationBody.RootElement.GetProperty("role").GetInt32());

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var currentUser = await _client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, currentUser.StatusCode);
        using var currentUserBody = JsonDocument.Parse(await currentUser.Content.ReadAsStringAsync(CancellationToken));
        Assert.Equal(username, currentUserBody.RootElement.GetProperty("username").GetString());

        using var protectedRequest = new HttpRequestMessage(HttpMethod.Get, "/api/properties");
        protectedRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var forbidden = await _client.SendAsync(protectedRequest, CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
    }
}
