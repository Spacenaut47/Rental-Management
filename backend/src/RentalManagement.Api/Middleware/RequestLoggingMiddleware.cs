using System.Diagnostics;
using Microsoft.AspNetCore.Routing;

namespace RentalManagement.Api.Middleware;

public sealed class RequestLoggingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<RequestLoggingMiddleware> _logger;

    public RequestLoggingMiddleware(
        RequestDelegate next,
        ILogger<RequestLoggingMiddleware> logger)
    {
        _next = next ?? throw new ArgumentNullException(nameof(next));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    public async Task InvokeAsync(HttpContext context)
    {
        var activity = Activity.Current;
        var properties = new Dictionary<string, object?>
        {
            ["Operation"] = "Http.Request",
            ["RequestId"] = context.TraceIdentifier,
        };

        if (activity is not null)
        {
            properties["TraceId"] = activity.TraceId.ToString();
            properties["SpanId"] = activity.SpanId.ToString();
        }

        using var scope = _logger.BeginScope(properties);
        var stopwatch = Stopwatch.StartNew();

        try
        {
            await _next(context);
        }
        finally
        {
            stopwatch.Stop();
            var route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "unmatched";
            var statusCode = context.Response.StatusCode;
            var logLevel = statusCode switch
            {
                >= 500 => LogLevel.Error,
                StatusCodes.Status401Unauthorized or StatusCodes.Status403Forbidden or StatusCodes.Status429TooManyRequests
                    => LogLevel.Warning,
                _ => LogLevel.Information,
            };

            _logger.Log(
                logLevel,
                "HTTP {RequestMethod} {Route} responded with {StatusCode} in {ElapsedMs:0.000} ms",
                context.Request.Method,
                route,
                statusCode,
                stopwatch.Elapsed.TotalMilliseconds);
        }
    }
}
