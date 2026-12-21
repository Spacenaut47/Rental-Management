using System.Security.Cryptography;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Stores;
using RentalManagement.Infrastructure.Security;
using Xunit;

namespace RentalManagement.Tests.Services;

public class AuthServiceTests
{
    private static readonly DateTimeOffset BaseNow = new(2026, 12, 21, 12, 0, 0, TimeSpan.Zero);

    private static string GenerateCredential()
        => $"{Convert.ToBase64String(RandomNumberGenerator.GetBytes(16))}!Aa1";

    private static JwtOptions CreateJwtOptions() => new()
    {
        Issuer = "RentalManagement.Tests",
        Audience = "RentalManagement.Tests",
        Key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
        AccessTokenMinutes = 15,
        RefreshTokenDays = 7
    };

    private static AuthService CreateService(AppDbContext db, TimeProvider timeProvider, JwtOptions? jwt = null)
    {
        var options = jwt ?? CreateJwtOptions();
        return new AuthService(
            new UserStore(db),
            new RefreshTokenStore(db),
            new PasswordHasher(),
            new TokenService(options, timeProvider),
            new AuditLogWriter(db),
            new UnitOfWork(db),
            timeProvider);
    }

    private static async Task<(User User, string Credential)> SeedUserAsync(
        AppDbContext db,
        CancellationToken cancellationToken)
    {
        var credential = GenerateCredential();
        var username = $"user-{Guid.NewGuid():N}";
        var user = new User
        {
            Username = username,
            Email = $"{username}@test.local",
            NormalizedUsername = username.ToUpperInvariant(),
            NormalizedEmail = $"{username}@test.local".ToUpperInvariant(),
            PasswordHash = new PasswordHasher().HashPassword(credential),
            LegacyPasswordHash = [],
            LegacyPasswordSalt = [],
            Role = RoleType.Manager
        };
        db.Users.Add(user);
        await db.SaveChangesAsync(cancellationToken);
        return (user, credential);
    }

    [Fact]
    public async Task LoginAsync_IssuesShortLivedAccessToken_AndStoresHashedRefreshToken()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var (user, credential) = await SeedUserAsync(database.Db, cancellationToken);
        var time = new FixedTimeProvider(BaseNow);
        var sut = CreateService(database.Db, time);

        var session = await sut.LoginAsync(user.Username, credential, cancellationToken);

        session.Should().NotBeNull();
        session!.Response.AccessToken.Should().NotBeNullOrWhiteSpace();
        session.Response.ExpiresAtUtc.Should().Be(BaseNow.UtcDateTime.AddMinutes(15));
        session.RefreshToken.Should().NotBeNullOrWhiteSpace();
        session.RefreshTokenExpiresAtUtc.Should().Be(BaseNow.UtcDateTime.AddDays(7));

        var stored = await database.Db.RefreshTokens.AsNoTracking().SingleAsync(cancellationToken);
        stored.UserId.Should().Be(user.Id);
        stored.TokenHash.Should().NotBe(session.RefreshToken);
        stored.FamilyId.Should().NotBeNullOrWhiteSpace();
        stored.UsedAtUtc.Should().BeNull();
        stored.RevokedAtUtc.Should().BeNull();
    }

    [Fact]
    public async Task RefreshAsync_RotatesToken_AndMarksPreviousTokenUsed()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var (user, credential) = await SeedUserAsync(database.Db, cancellationToken);
        var time = new MutableTimeProvider(BaseNow);
        var sut = CreateService(database.Db, time);

        var initial = await sut.LoginAsync(user.Username, credential, cancellationToken);
        initial.Should().NotBeNull();

        time.Advance(TimeSpan.FromMinutes(10));
        var rotated = await sut.RefreshAsync(initial!.RefreshToken, cancellationToken);

        rotated.Should().NotBeNull();
        rotated!.RefreshToken.Should().NotBe(initial.RefreshToken);
        rotated.Response.AccessToken.Should().NotBeNullOrWhiteSpace();
        rotated.Response.ExpiresAtUtc.Should().Be(time.GetUtcNow().UtcDateTime.AddMinutes(15));

        var tokens = await database.Db.RefreshTokens
            .AsNoTracking()
            .OrderBy(t => t.Id)
            .ToListAsync(cancellationToken);
        tokens.Should().HaveCount(2);
        tokens[0].FamilyId.Should().Be(tokens[1].FamilyId);
        tokens[0].UsedAtUtc.Should().Be(time.GetUtcNow().UtcDateTime);
        tokens[0].RevokedAtUtc.Should().Be(time.GetUtcNow().UtcDateTime);
        tokens[0].RevokedReason.Should().Be("Rotated");
        tokens[0].ReplacedByTokenHash.Should().Be(tokens[1].TokenHash);
        tokens[1].UsedAtUtc.Should().BeNull();
        tokens[1].RevokedAtUtc.Should().BeNull();
    }

    [Fact]
    public async Task RefreshAsync_RevokesEntireFamily_WhenAlreadyUsedTokenIsReplayed()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var (user, credential) = await SeedUserAsync(database.Db, cancellationToken);
        var time = new MutableTimeProvider(BaseNow);
        var sut = CreateService(database.Db, time);

        var initial = await sut.LoginAsync(user.Username, credential, cancellationToken);
        time.Advance(TimeSpan.FromMinutes(5));
        var rotated = await sut.RefreshAsync(initial!.RefreshToken, cancellationToken);
        rotated.Should().NotBeNull();

        time.Advance(TimeSpan.FromMinutes(1));
        var replayResult = await sut.RefreshAsync(initial.RefreshToken, cancellationToken);
        replayResult.Should().BeNull("replaying a rotated token must be rejected");

        var afterReuseResult = await sut.RefreshAsync(rotated!.RefreshToken, cancellationToken);
        afterReuseResult.Should().BeNull("reuse detection must revoke the active descendant token");

        var tokens = await database.Db.RefreshTokens.AsNoTracking().ToListAsync(cancellationToken);
        tokens.Should().OnlyContain(t => t.RevokedAtUtc != null);
        tokens.Should().Contain(t => t.RevokedReason == "ReuseDetected");

        var audits = await database.Db.AuditLogs.AsNoTracking().ToListAsync(cancellationToken);
        audits.Should().ContainSingle(a =>
            a.Action == "ReuseDetected" &&
            a.EntityName == nameof(RefreshToken));
    }

    [Fact]
    public async Task RefreshAsync_RejectsExpiredToken()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var (user, credential) = await SeedUserAsync(database.Db, cancellationToken);
        var time = new MutableTimeProvider(BaseNow);
        var sut = CreateService(database.Db, time);

        var initial = await sut.LoginAsync(user.Username, credential, cancellationToken);
        time.Advance(TimeSpan.FromDays(8));

        var result = await sut.RefreshAsync(initial!.RefreshToken, cancellationToken);

        result.Should().BeNull();
        var stored = await database.Db.RefreshTokens.AsNoTracking().SingleAsync(cancellationToken);
        stored.RevokedReason.Should().Be("Expired");
    }

    [Fact]
    public async Task LogoutAsync_RevokesFamily_SoSubsequentRefreshFails()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var (user, credential) = await SeedUserAsync(database.Db, cancellationToken);
        var time = new MutableTimeProvider(BaseNow);
        var sut = CreateService(database.Db, time);

        var initial = await sut.LoginAsync(user.Username, credential, cancellationToken);
        await sut.LogoutAsync(initial!.RefreshToken, cancellationToken);

        var refreshed = await sut.RefreshAsync(initial.RefreshToken, cancellationToken);
        refreshed.Should().BeNull();

        var stored = await database.Db.RefreshTokens.AsNoTracking().SingleAsync(cancellationToken);
        stored.RevokedReason.Should().Be("Logout");
        stored.RevokedAtUtc.Should().Be(BaseNow.UtcDateTime);
    }

    private sealed class MutableTimeProvider(DateTimeOffset initial) : TimeProvider
    {
        private DateTimeOffset _now = initial;
        public void Advance(TimeSpan by) => _now = _now.Add(by);
        public override DateTimeOffset GetUtcNow() => _now;
    }
}
