namespace RentalManagement.Api.Security;

internal static class AuthCookies
{
    public const string RefreshTokenCookieName = "rm_refresh_token";
    private const string CookiePath = "/api/auth";

    public static void AppendRefreshToken(
        HttpResponse response,
        string refreshToken,
        DateTime expiresAtUtc,
        IHostEnvironment environment)
    {
        response.Cookies.Append(
            RefreshTokenCookieName,
            refreshToken,
            BuildOptions(expiresAtUtc, environment));
    }

    public static void DeleteRefreshToken(
        HttpResponse response,
        IHostEnvironment environment)
    {
        response.Cookies.Delete(
            RefreshTokenCookieName,
            BuildOptions(expiresAtUtc: null, environment));
    }

    private static CookieOptions BuildOptions(
        DateTime? expiresAtUtc,
        IHostEnvironment environment)
        => new()
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Secure = !environment.IsDevelopment(),
            Path = CookiePath,
            IsEssential = true,
            Expires = expiresAtUtc.HasValue
                ? new DateTimeOffset(DateTime.SpecifyKind(expiresAtUtc.Value, DateTimeKind.Utc))
                : null
        };
}
