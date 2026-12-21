namespace RentalManagement.Api.Security;

internal static class AuthCookies
{
    public const string RefreshTokenCookieName = "rm_refresh_token";
    private const string CookiePath = "/api/auth";

    public static void AppendRefreshToken(
        HttpResponse response,
        string refreshToken,
        DateTime expiresAtUtc)
    {
        response.Cookies.Append(
            RefreshTokenCookieName,
            refreshToken,
            BuildOptions(expiresAtUtc));
    }

    public static void DeleteRefreshToken(HttpResponse response)
    {
        response.Cookies.Delete(
            RefreshTokenCookieName,
            BuildOptions(expiresAtUtc: null));
    }

    private static CookieOptions BuildOptions(DateTime? expiresAtUtc)
        => new()
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Secure = true,
            Path = CookiePath,
            IsEssential = true,
            Expires = expiresAtUtc.HasValue
                ? new DateTimeOffset(DateTime.SpecifyKind(expiresAtUtc.Value, DateTimeKind.Utc))
                : null
        };
}
