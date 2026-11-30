using System.Net;
using System.Threading.RateLimiting;
using backend.Security;
using Microsoft.AspNetCore.Http;

namespace backend.Tests.Security;

public class LoginRateLimitPolicyTests
{
    [Fact]
    public async Task LoginRateLimit_IsPerClientIp()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        using var limiter = PartitionedRateLimiter.Create<HttpContext, string>(
            LoginRateLimitPolicy.GetPartition);

        var firstClient = CreateContext("192.0.2.10");
        for (var attempt = 0; attempt < 5; attempt++)
        {
            using var lease = await limiter.AcquireAsync(firstClient, 1, cancellationToken);
            Assert.True(lease.IsAcquired);
        }

        using (var blocked = await limiter.AcquireAsync(firstClient, 1, cancellationToken))
            Assert.False(blocked.IsAcquired);

        using var secondClientLease = await limiter.AcquireAsync(
            CreateContext("192.0.2.11"), 1, cancellationToken);
        Assert.True(secondClientLease.IsAcquired);
    }

    private static HttpContext CreateContext(string address)
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse(address);
        return context;
    }
}
