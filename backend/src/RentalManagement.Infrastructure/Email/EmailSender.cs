using System.Net;
using System.Net.Mail;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using RentalManagement.Application.Contracts;

namespace RentalManagement.Infrastructure.Email;

/// <summary>
/// Development/no-configuration sender. It deliberately logs only routing data,
/// never the message body, so invitation tokens do not end up in logs.
/// </summary>
public class LoggingEmailSender : IEmailSender
{
    private readonly ILogger<LoggingEmailSender> _logger;

    public LoggingEmailSender(ILogger<LoggingEmailSender> logger)
        => _logger = logger ?? throw new ArgumentNullException(nameof(logger));

    public Task SendAsync(
        string to,
        string subject,
        string body,
        CancellationToken cancellationToken = default)
    {
        _logger.LogInformation(
            "Email delivery is not configured. Message for {Recipient} with subject {Subject} was not sent.",
            to,
            subject);
        return Task.CompletedTask;
    }
}

/// <summary>
/// Test-only transport that writes outbound messages to a local directory so
/// end-to-end tests can follow delivered links. It is registered only in the
/// Development environment when Email:TestSinkDirectory is configured, so it is
/// never active in a deployed environment.
/// </summary>
public class FileEmailSender : IEmailSender
{
    private readonly string _directory;
    private readonly ILogger<FileEmailSender> _logger;

    public FileEmailSender(IConfiguration configuration, ILogger<FileEmailSender> logger)
    {
        _directory = configuration["Email:TestSinkDirectory"]
            ?? throw new InvalidOperationException("Email:TestSinkDirectory must be configured.");
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    public async Task SendAsync(
        string to,
        string subject,
        string body,
        CancellationToken cancellationToken = default)
    {
        Directory.CreateDirectory(_directory);

        var path = Path.Combine(
            _directory,
            $"{DateTime.UtcNow:yyyyMMddHHmmssfff}-{Guid.NewGuid():N}.json");
        var temporaryPath = $"{path}.tmp";
        var payload = JsonSerializer.Serialize(new
        {
            to,
            subject,
            body,
            sentAtUtc = DateTime.UtcNow
        });

        await File.WriteAllTextAsync(temporaryPath, payload, cancellationToken);
        File.Move(temporaryPath, path);

        // Never log the body: it contains a single-use link.
        _logger.LogInformation(
            "Captured {Subject} for {Recipient} in the email test sink.",
            subject,
            to);
    }
}

public class SmtpEmailSender : IEmailSender
{
    private readonly IConfiguration _configuration;
    private readonly ILogger<SmtpEmailSender> _logger;

    public SmtpEmailSender(IConfiguration configuration, ILogger<SmtpEmailSender> logger)
    {
        _configuration = configuration ?? throw new ArgumentNullException(nameof(configuration));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    public async Task SendAsync(
        string to,
        string subject,
        string body,
        CancellationToken cancellationToken = default)
    {
        var host = _configuration["Email:Smtp:Host"];
        var from = _configuration["Email:Smtp:From"];
        if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(from))
            throw new InvalidOperationException("Email SMTP delivery is not fully configured.");

        using var message = new MailMessage(from, to, subject, body);
        using var client = new SmtpClient(host)
        {
            Port = _configuration.GetValue("Email:Smtp:Port", 587),
            EnableSsl = _configuration.GetValue("Email:Smtp:EnableSsl", true),
            DeliveryMethod = SmtpDeliveryMethod.Network
        };

        var username = _configuration["Email:Smtp:Username"];
        var password = _configuration["Email:Smtp:Password"];
        if (!string.IsNullOrWhiteSpace(username))
            client.Credentials = new NetworkCredential(username, password);

        await client.SendMailAsync(message, cancellationToken);
        _logger.LogInformation("Sent {Subject} to {Recipient}.", subject, to);
    }
}
