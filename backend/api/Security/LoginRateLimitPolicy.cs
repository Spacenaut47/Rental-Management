using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http;

namespace backend.Security;

public static class LoginRateLimitPolicy
{
    public static RateLimitPartition<string> GetPartition(HttpContext context, int permitLimit = 5)
    {
        var clientIp = context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return RateLimitPartition.GetFixedWindowLimiter(clientIp, _ => new FixedWindowRateLimiterOptions
        {
            AutoReplenishment = true,
            PermitLimit = permitLimit,
            QueueLimit = 0,
            Window = TimeSpan.FromMinutes(1)
        });
    }
}
