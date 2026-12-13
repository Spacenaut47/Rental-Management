using System.Net;
using System.Threading.RateLimiting;
using RentalManagement.Api.Security;
using Microsoft.AspNetCore.Http;

namespace RentalManagement.Tests.Security;

public class IpRateLimitPolicyTests
{
    [Fact]
    public async Task LoginRateLimit_IsPerClientIp()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        using var limiter = PartitionedRateLimiter.Create<HttpContext, string>(
            context => IpRateLimitPolicy.GetPartition(context));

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

    [Fact]
    public async Task LoginRateLimit_UsesConfiguredPermitLimit()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        using var limiter = PartitionedRateLimiter.Create<HttpContext, string>(
            context => IpRateLimitPolicy.GetPartition(context, 8));
        var client = CreateContext("192.0.2.10");

        for (var attempt = 0; attempt < 8; attempt++)
        {
            using var lease = await limiter.AcquireAsync(client, 1, cancellationToken);
            Assert.True(lease.IsAcquired);
        }

        using var blocked = await limiter.AcquireAsync(client, 1, cancellationToken);
        Assert.False(blocked.IsAcquired);
    }

    private static HttpContext CreateContext(string address)
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse(address);
        return context;
    }
}
