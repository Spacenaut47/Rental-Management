using System.Diagnostics;
using RentalManagement.Api.Middleware;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.Logging;
using Xunit;

namespace RentalManagement.Tests.Middleware;

public sealed class RequestLoggingMiddlewareTests
{
    [Theory]
    [InlineData(StatusCodes.Status200OK, LogLevel.Information)]
    [InlineData(StatusCodes.Status401Unauthorized, LogLevel.Warning)]
    [InlineData(StatusCodes.Status429TooManyRequests, LogLevel.Warning)]
    [InlineData(StatusCodes.Status500InternalServerError, LogLevel.Error)]
    public async Task LogsSafeRequestFieldsAndCorrelation(
        int statusCode,
        LogLevel expectedLogLevel)
    {
        var context = new DefaultHttpContext();
        context.Request.Method = HttpMethods.Get;
        context.Request.Path = "/api/tenants/private-tenant-id";
        context.Request.QueryString = new QueryString("?email=private@example.test");
        context.Response.StatusCode = statusCode;
        context.TraceIdentifier = "request-id";
        context.SetEndpoint(new RouteEndpoint(
            _ => Task.CompletedTask,
            RoutePatternFactory.Parse("/api/tenants/{id}"),
            0,
            new EndpointMetadataCollection(),
            "Tenant endpoint"));

        var logger = new CapturingLogger<RequestLoggingMiddleware>();
        var middleware = new RequestLoggingMiddleware(_ => Task.CompletedTask, logger);
        using var activity = new Activity("test-request")
            .SetIdFormat(ActivityIdFormat.W3C)
            .Start();

        await middleware.InvokeAsync(context);

        var log = Assert.Single(logger.Logs);
        Assert.Equal(expectedLogLevel, log.Level);
        Assert.Equal(HttpMethods.Get, log.Properties["RequestMethod"]);
        Assert.Equal("/api/tenants/{id}", log.Properties["Route"]);
        Assert.Equal(statusCode, log.Properties["StatusCode"]);
        Assert.DoesNotContain("private-tenant-id", log.Message);
        Assert.DoesNotContain("private@example.test", log.Message);

        Assert.Equal("Http.Request", logger.ScopeProperties["Operation"]);
        Assert.Equal("request-id", logger.ScopeProperties["RequestId"]);
        Assert.Equal(activity.TraceId.ToString(), logger.ScopeProperties["TraceId"]);
        Assert.Equal(activity.SpanId.ToString(), logger.ScopeProperties["SpanId"]);
    }

    private sealed class CapturingLogger<T> : ILogger<T>
    {
        public List<CapturedLog> Logs { get; } = [];
        public IReadOnlyDictionary<string, object?> ScopeProperties { get; private set; }
            = new Dictionary<string, object?>();

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull
        {
            if (state is IEnumerable<KeyValuePair<string, object?>> properties)
            {
                ScopeProperties = properties.ToDictionary(property => property.Key, property => property.Value);
            }

            return NullScope.Instance;
        }

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel,
            EventId eventId,
            TState state,
            Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            var properties = state is IEnumerable<KeyValuePair<string, object?>> values
                ? values.ToDictionary(property => property.Key, property => property.Value)
                : new Dictionary<string, object?>();
            Logs.Add(new CapturedLog(logLevel, properties, formatter(state, exception)));
        }
    }

    private sealed record CapturedLog(
        LogLevel Level,
        IReadOnlyDictionary<string, object?> Properties,
        string Message);

    private sealed class NullScope : IDisposable
    {
        public static NullScope Instance { get; } = new();

        public void Dispose()
        {
        }
    }
}
