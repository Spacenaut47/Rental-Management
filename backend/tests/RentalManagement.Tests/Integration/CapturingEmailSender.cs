using System.Collections.Concurrent;
using RentalManagement.Application.Contracts;

namespace RentalManagement.Tests.Integration;

public sealed record CapturedEmail(string To, string Subject, string Body);

/// <summary>
/// Test transport that records outbound mail so recovery flows can be exercised
/// without a real SMTP server. It is never registered outside the test host.
/// </summary>
public sealed class CapturingEmailSender : IEmailSender
{
    public static ConcurrentQueue<CapturedEmail> Messages { get; } = new();

    public Task SendAsync(
        string to,
        string subject,
        string body,
        CancellationToken cancellationToken = default)
    {
        Messages.Enqueue(new CapturedEmail(to, subject, body));
        return Task.CompletedTask;
    }

    public static void Clear()
    {
        while (Messages.TryDequeue(out _))
        {
        }
    }
}
