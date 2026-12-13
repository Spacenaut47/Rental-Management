using RentalManagement.Api.Middleware;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.Logging;

namespace RentalManagement.Tests.Middleware;

public sealed class ErrorHandlingMiddlewareTests
{
    [Fact]
    public async Task LogsStructuredExceptionContextWithoutConcretePath()
    {
        var context = new DefaultHttpContext();
        context.Request.Method = HttpMethods.Get;
        context.Request.Path = "/api/tenants/private-tenant-id";
        context.SetEndpoint(new RouteEndpoint(
            _ => Task.CompletedTask,
            RoutePatternFactory.Parse("/api/tenants/{id}"),
            0,
            new EndpointMetadataCollection(),
            "Tenant endpoint"));
        var exception = new InvalidOperationException("Conflict");
        var logger = new CapturingLogger<ErrorHandlingMiddleware>();
        var middleware = new ErrorHandlingMiddleware(_ => throw exception, logger);

        await middleware.InvokeAsync(context);

        var log = Assert.Single(logger.Logs);
        Assert.Equal(LogLevel.Warning, log.Level);
        Assert.Same(exception, log.Exception);
        Assert.Equal("request.conflict", log.Properties["ErrorCode"]);
        Assert.Equal(nameof(InvalidOperationException), log.Properties["ExceptionType"]);
        Assert.Equal(StatusCodes.Status409Conflict, log.Properties["StatusCode"]);
        Assert.Equal(HttpMethods.Get, log.Properties["HttpMethod"]);
        Assert.Equal("/api/tenants/{id}", log.Properties["RouteTemplate"]);
        Assert.DoesNotContain("private-tenant-id", log.Message);
        Assert.Equal(StatusCodes.Status409Conflict, context.Response.StatusCode);
    }

    private sealed class CapturingLogger<T> : ILogger<T>
    {
        public List<CapturedLog> Logs { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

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
            Logs.Add(new CapturedLog(logLevel, properties, exception, formatter(state, exception)));
        }
    }

    private sealed record CapturedLog(
        LogLevel Level,
        IReadOnlyDictionary<string, object?> Properties,
        Exception? Exception,
        string Message);
}
