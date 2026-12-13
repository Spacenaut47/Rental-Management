using RentalManagement.Application.Dtos.Logging;
using RentalManagement.Api.Logging;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/client-logs")]
[AllowAnonymous]
[EnableRateLimiting("client-logs")]
public sealed class ClientLogsController : ControllerBase
{
    private const int MaxBatchSize = 20;
    private const int MaxMessageLength = 3000;
    private readonly ILogger<ClientLogsController> _logger;

    public ClientLogsController(ILogger<ClientLogsController> logger)
        => _logger = logger ?? throw new ArgumentNullException(nameof(logger));

    [HttpPost]
    [RequestSizeLimit(256 * 1024)]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public IActionResult Receive([FromBody] ClientLogBatchRequest request)
    {
        if (request.Entries is not { Count: > 0 and <= MaxBatchSize })
        {
            return BadRequest(new { message = "The log batch must contain between 1 and 20 entries." });
        }

        var validatedEntries = new List<(ClientLogEntry Entry, string Message, LogLevel Level)>(request.Entries.Count);
        foreach (var entry in request.Entries)
        {
            var message = entry?.Message;
            if (entry is null
                || !TryGetLogLevel(entry.Level, out var logLevel)
                || string.IsNullOrWhiteSpace(message)
                || message.Length > MaxMessageLength)
            {
                return BadRequest(new { message = "The log batch contains an invalid entry." });
            }

            validatedEntries.Add((entry, message, logLevel));
        }

        foreach (var (entry, message, logLevel) in validatedEntries)
        {
            _logger.Log(
                logLevel,
                "Frontend console {ClientLevel}: {ClientMessage} at {ClientTimestampUtc}",
                entry.Level,
                ClientLogRedactor.Redact(message),
                entry.TimestampUtc?.ToUniversalTime());
        }

        return Accepted();
    }

    private static bool TryGetLogLevel(string? level, out LogLevel logLevel)
    {
        logLevel = level?.ToLowerInvariant() switch
        {
            "trace" => LogLevel.Trace,
            "debug" => LogLevel.Debug,
            "log" or "info" => LogLevel.Information,
            "warn" => LogLevel.Warning,
            "error" => LogLevel.Error,
            _ => LogLevel.None
        };

        return logLevel != LogLevel.None;
    }
}
