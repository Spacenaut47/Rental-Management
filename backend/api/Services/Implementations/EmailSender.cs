using System.Net;
using System.Net.Mail;
using backend.Services.Interfaces;

namespace backend.Services.Implementations;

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
