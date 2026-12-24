using System.Net;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using FluentValidation;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.IdentityModel.Tokens;
using RentalManagement.Api.Health;
using RentalManagement.Api.Middleware;
using RentalManagement.Api.OpenApi;
using RentalManagement.Api.Security;
using RentalManagement.Api.Workers;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Mapping;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Application.Validators.Auth;
using RentalManagement.Infrastructure.Email;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Infrastructure.Persistence.Stores;
using RentalManagement.Infrastructure.Security;
using RentalManagement.Infrastructure.Services;
using Scalar.AspNetCore;
using Serilog;

Serilog.Debugging.SelfLog.Enable(Console.Error);

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSerilog((services, loggerConfiguration) =>
    loggerConfiguration
        .ReadFrom.Configuration(builder.Configuration)
        .ReadFrom.Services(services)
        .Enrich.FromLogContext());

var jwtOptions = builder.Configuration.GetSection("Jwt").Get<JwtOptions>() ?? new JwtOptions();
if (string.IsNullOrWhiteSpace(jwtOptions.Issuer)) throw new InvalidOperationException("Jwt:Issuer must be configured.");
if (string.IsNullOrWhiteSpace(jwtOptions.Audience)) throw new InvalidOperationException("Jwt:Audience must be configured.");
if (string.IsNullOrWhiteSpace(jwtOptions.Key) || jwtOptions.Key.Length < 32)
    throw new InvalidOperationException("Jwt:Key must be at least 32 characters.");
if (jwtOptions.AccessTokenMinutes <= 0)
    throw new InvalidOperationException("Jwt:AccessTokenMinutes must be greater than zero.");
if (jwtOptions.RefreshTokenDays <= 0)
    throw new InvalidOperationException("Jwt:RefreshTokenDays must be greater than zero.");
if (!builder.Environment.IsDevelopment() && jwtOptions.Key.Contains("REPLACE_WITH", StringComparison.OrdinalIgnoreCase))
    throw new InvalidOperationException("Jwt:Key must be replaced with a secure value outside Development.");

// 1) Configuration
builder.Services.AddSingleton(jwtOptions);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(new AccountRecoveryOptions
{
    LifetimeMinutes = builder.Configuration.GetValue("AccountRecovery:LifetimeMinutes", 60)
});
builder.Services.AddSingleton(new TenantInvitationOptions
{
    LifetimeHours = builder.Configuration.GetValue("TenantInvitations:LifetimeHours", 168)
});
builder.Services.AddSingleton(new LeaseAgreementOptions
{
    SigningWindowDays = builder.Configuration.GetValue("Agreements:SigningWindowDays", 30)
});
builder.Services.AddSingleton(new PortalOptions
{
    BaseUrl = builder.Configuration["Email:PortalBaseUrl"] ?? "http://localhost:5173"
});
builder.Services.AddSingleton(new ExportOptions
{
    MaxRows = builder.Configuration.GetValue("Exports:MaxRows", 10_000)
});
var exchangeRateOptions = builder.Configuration.GetSection("ExchangeRates").Get<ExchangeRateOptions>() ?? new ExchangeRateOptions();
builder.Services.AddMemoryCache();
builder.Services.AddSingleton<ISecurityStampCache, MemorySecurityStampCache>();
builder.Services.AddSingleton(exchangeRateOptions);
builder.Services.AddSingleton<ExchangeRateCache>();
builder.Services.AddHttpClient<IExchangeRateService, FrankfurterExchangeRateService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(Math.Max(1, exchangeRateOptions.TimeoutSeconds));
});

// 2) DbContext (SQLite)
builder.Services.AddDbContextPool<AppDbContext>(opt =>
{
    opt.UseSqlite(
        builder.Configuration.GetConnectionString("DefaultConnection") ?? "Data Source=app.db;",
        sqlite => sqlite.MigrationsAssembly(typeof(AppDbContext).Assembly.FullName));
    opt.AddInterceptors(new SqlitePragmaConnectionInterceptor());
});

// 3) AutoMapper
builder.Services.AddAutoMapper(cfg =>
{
    cfg.AddProfile<MappingProfile>();
});

// 4) FluentValidation
builder.Services.AddValidatorsFromAssemblyContaining<RegisterRequestValidator>();

// 5) Auth / JWT
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.RequireHttpsMetadata = !builder.Environment.IsDevelopment();
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.Key)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30)
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var userIdValue = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                var tokenStamp = context.Principal?.FindFirstValue(ClaimNames.SecurityStamp);
                if (!int.TryParse(userIdValue, out var userId) || string.IsNullOrWhiteSpace(tokenStamp))
                {
                    context.Fail("Access token is missing session metadata.");
                    return;
                }

                var stampCache = context.HttpContext.RequestServices.GetRequiredService<ISecurityStampCache>();
                if (!stampCache.TryGet(userId, out var currentStamp))
                {
                    var version = stampCache.GetVersion(userId);
                    var users = context.HttpContext.RequestServices.GetRequiredService<IUserStore>();
                    currentStamp = await users.GetSecurityStampAsync(
                        userId,
                        context.HttpContext.RequestAborted);
                    if (currentStamp is not null)
                        stampCache.Set(userId, currentStamp, version);
                }

                if (currentStamp is null ||
                    !string.Equals(currentStamp, tokenStamp, StringComparison.Ordinal))
                {
                    context.Fail("Access token has been revoked.");
                }
            }
        };
    });

builder.Services.AddAuthorization(options =>
{
    Policies.AddRolePolicies(options);
});
builder.Services.AddRateLimiter(options =>
{
    var authPermitsPerMinute = builder.Configuration.GetValue("RateLimiting:LoginPermitsPerMinute", 5);
    var refreshPermitsPerMinute = builder.Configuration.GetValue("RateLimiting:RefreshPermitsPerMinute", 30);
    var clientLogPermitsPerMinute = builder.Configuration.GetValue("RateLimiting:ClientLogPermitsPerMinute", 30);
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", context => IpRateLimitPolicy.GetPartition(context, authPermitsPerMinute));
    options.AddPolicy("refresh", context => IpRateLimitPolicy.GetPartition(context, refreshPermitsPerMinute));
    options.AddPolicy("client-logs", context => IpRateLimitPolicy.GetPartition(context, clientLogPermitsPerMinute));
});
var knownForwardingProxies = builder.Configuration
    .GetSection("ForwardedHeaders:KnownProxies")
    .Get<string[]>() ?? [];
var knownForwardingNetworks = builder.Configuration
    .GetSection("ForwardedHeaders:KnownNetworks")
    .Get<string[]>() ?? [];
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    foreach (var proxy in knownForwardingProxies)
    {
        if (!IPAddress.TryParse(proxy, out var address))
            throw new InvalidOperationException($"Invalid forwarded proxy IP address '{proxy}'.");
        options.KnownProxies.Add(address);
    }

    foreach (var cidr in knownForwardingNetworks)
    {
        if (!System.Net.IPNetwork.TryParse(cidr, out var network))
            throw new InvalidOperationException($"Invalid forwarded network CIDR '{cidr}'.");
        options.KnownIPNetworks.Add(network);
    }
});

// 6) CORS
const string FrontendCors = "FrontendCors";
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:5173", "http://127.0.0.1:5173"];

builder.Services.AddCors(options =>
{
    options.AddPolicy(FrontendCors, policy =>
    {
        policy
            .WithOrigins(allowedOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

// 7) OpenAPI + Scalar
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddOpenApi("v1", options =>
{
    options.AddDocumentTransformer<BearerSecuritySchemeTransformer>();
});

// 8) Controllers and response compression. ASP.NET Core 11 defaults to
// Zstandard, then Brotli, then gzip based on Accept-Encoding; CSV exports
// are included because spreadsheet exports compress well.
// HTTPS is enabled because production traffic arrives over HTTPS through
// the platform proxy (TLS is terminated before Kestrel sees the request).
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.MimeTypes =
    [
        "application/json",
        "application/problem+json",
        "application/openapi+json",
        "text/plain",
        "text/csv"
    ];
});
builder.Services.AddControllers();
builder.Services
    .AddHealthChecks()
    .AddCheck<LogDatabaseHealthCheck>("logging")
    .AddCheck<AppDatabaseHealthCheck>("database");

// 9) Persistence ports, security, and application services
builder.Services.AddScoped<IUnitOfWork, UnitOfWork>();
builder.Services.AddScoped<IPropertyStore, PropertyStore>();
builder.Services.AddScoped<ITenantStore, TenantStore>();
builder.Services.AddScoped<IUnitStore, UnitStore>();
builder.Services.AddScoped<ILeaseStore, LeaseStore>();
builder.Services.AddScoped<IPaymentStore, PaymentStore>();
builder.Services.AddScoped<IRentInvoiceStore, RentInvoiceStore>();
builder.Services.AddScoped<IIdempotencyStore, IdempotencyStore>();
builder.Services.AddScoped<IMaintenanceStore, MaintenanceStore>();
builder.Services.AddScoped<IUserStore, UserStore>();
builder.Services.AddScoped<ITenantInvitationStore, TenantInvitationStore>();
builder.Services.AddScoped<IPasswordResetTokenStore, PasswordResetTokenStore>();
builder.Services.AddScoped<IRefreshTokenStore, RefreshTokenStore>();
builder.Services.AddScoped<ILeaseAgreementStore, LeaseAgreementStore>();
builder.Services.AddScoped<IAuditLogWriter, AuditLogWriter>();
builder.Services.AddScoped<IAuditLogReader, AuditLogReader>();

builder.Services.AddScoped<IPropertyQueries, PropertyQueries>();
builder.Services.AddScoped<ITenantQueries, TenantQueries>();
builder.Services.AddScoped<IUnitQueries, UnitQueries>();
builder.Services.AddScoped<ILeaseQueries, LeaseQueries>();
builder.Services.AddScoped<IPaymentQueries, PaymentQueries>();
builder.Services.AddScoped<IRentInvoiceQueries, RentInvoiceQueries>();
builder.Services.AddScoped<IMaintenanceQueries, MaintenanceQueries>();
builder.Services.AddScoped<ITenantInvitationQueries, TenantInvitationQueries>();
builder.Services.AddScoped<ILeaseAgreementQueries, LeaseAgreementQueries>();
builder.Services.AddScoped<ITenantPortalQueries, TenantPortalQueries>();

builder.Services.AddScoped<IPasswordHasher, PasswordHasher>();
builder.Services.AddScoped<ITokenService, TokenService>();

builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IAccountRecoveryService, AccountRecoveryService>();
builder.Services.AddScoped<IPropertyService, PropertyService>();
builder.Services.AddScoped<IUnitService, UnitService>();
builder.Services.AddScoped<ITenantService, TenantService>();
builder.Services.AddScoped<ILeaseService, LeaseService>();
builder.Services.AddScoped<IPaymentService, PaymentService>();
builder.Services.AddScoped<IRentInvoiceService, RentInvoiceService>();
builder.Services.AddScoped<IMaintenanceService, MaintenanceService>();
builder.Services.AddScoped<ITenantInvitationService, TenantInvitationService>();
builder.Services.AddScoped<ITenantPortalService, TenantPortalService>();
builder.Services.AddScoped<ILeaseAgreementService, LeaseAgreementService>();
builder.Services.AddScoped<ILeaseAgreementExpiryProcessor, LeaseAgreementExpiryProcessor>();

builder.Services.AddScoped<IDashboardService, DashboardService>();
builder.Services.AddScoped<ISearchService, SearchService>();
builder.Services.AddScoped<IExportService, ExportService>();

builder.Services.AddHostedService<LeaseAgreementExpiryWorker>();

var emailSinkDirectory = builder.Configuration["Email:TestSinkDirectory"];
if (!string.IsNullOrWhiteSpace(emailSinkDirectory))
{
    if (!builder.Environment.IsDevelopment())
        throw new InvalidOperationException(
            "Email:TestSinkDirectory is only supported in the Development environment.");

    builder.Services.AddScoped<IEmailSender, FileEmailSender>();
}
else if (string.IsNullOrWhiteSpace(builder.Configuration["Email:Smtp:Host"]))
    builder.Services.AddScoped<IEmailSender, LoggingEmailSender>();
else
    builder.Services.AddScoped<IEmailSender, SmtpEmailSender>();

var app = builder.Build();

// Middleware
app.UseForwardedHeaders();
app.Use(async (context, next) =>
{
    context.Response.OnStarting(() =>
    {
        var headers = context.Response.Headers;
        headers.TryAdd("X-Content-Type-Options", "nosniff");
        headers.TryAdd("Referrer-Policy", "strict-origin-when-cross-origin");
        headers.TryAdd("X-Frame-Options", "DENY");
        return Task.CompletedTask;
    });
    await next();
});
app.UseResponseCompression();
app.UseRouting();
app.UseMiddleware<RequestLoggingMiddleware>();
app.UseMiddleware<ErrorHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference();
}

if (builder.Configuration.GetValue("HttpsRedirection:Enabled", true))
{
    if (!app.Environment.IsDevelopment())
    {
        app.UseHsts();
    }

    app.UseHttpsRedirection();
}

app.UseCors(FrontendCors);

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// The logging database check is the only registered health check; /health is
// an alias of /health/logging so generic probes (which expect a bare /health
// route) report the same status instead of 404.
var healthCheckOptions = new HealthCheckOptions
{
    Predicate = check => check.Name == "logging",
    ResultStatusCodes =
    {
        [HealthStatus.Healthy] = StatusCodes.Status200OK,
        [HealthStatus.Degraded] = StatusCodes.Status503ServiceUnavailable,
        [HealthStatus.Unhealthy] = StatusCodes.Status503ServiceUnavailable
    },
    ResponseWriter = async (context, report) =>
    {
        context.Response.ContentType = "application/json";
        await JsonSerializer.SerializeAsync(
            context.Response.Body,
            new
            {
                status = report.Status.ToString(),
                checks = report.Entries.Select(entry => new
                {
                    name = entry.Key,
                    status = entry.Value.Status.ToString(),
                    description = entry.Value.Description,
                    data = entry.Value.Data
                })
            },
            cancellationToken: context.RequestAborted);
    }
};
app.MapHealthChecks("/health/logging", healthCheckOptions);
app.MapHealthChecks("/health", new HealthCheckOptions
{
    Predicate = _ => true,
    ResultStatusCodes = healthCheckOptions.ResultStatusCodes,
    ResponseWriter = healthCheckOptions.ResponseWriter
});

// DB migrate + seed (safer)
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();

    try
    {
        logger.LogInformation("Applying EF migrations (if any)...");
        // Use migrations in all environments to keep things consistent.
        // EnsureCreated() is avoided to prevent divergence from migrations.
        await db.Database.MigrateAsync();

        logger.LogInformation("Running idempotent seed...");
        var adminPassword = builder.Environment.IsDevelopment()
            ? "Admin@12345"
            : builder.Configuration["Seed:AdminPassword"];
        var seedSampleData = builder.Configuration.GetValue("Seed:SampleData", builder.Environment.IsDevelopment());
        await SeedData.InitializeAsync(db, hasher, adminPassword, seedSampleData);

        logger.LogInformation("Database setup completed successfully.");
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "An error occurred while setting up the database.");
        throw;
    }
}
await app.RunAsync();

public partial class Program { }
