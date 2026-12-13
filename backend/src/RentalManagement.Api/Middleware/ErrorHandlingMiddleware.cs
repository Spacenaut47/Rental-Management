using System.Text.Json;
using FluentValidation;
using Microsoft.AspNetCore.Routing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace RentalManagement.Api.Middleware;

public class ErrorHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ErrorHandlingMiddleware> _logger;

    public ErrorHandlingMiddleware(RequestDelegate next, ILogger<ErrorHandlingMiddleware> logger)
    {
        _next = next ?? throw new ArgumentNullException(nameof(next));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            var (status, reason, message, errorCode) = ex switch
            {
                ValidationException validationEx => (
                    400,
                    "Bad request",
                    string.Join(" ", validationEx.Errors.Select(e => e.ErrorMessage)),
                    "request.validation_failed"),
                ArgumentException argEx => (400, "Bad request", argEx.Message, "request.invalid_argument"),
                InvalidOperationException opEx => (409, "Conflict", opEx.Message, "request.conflict"),
                UnauthorizedAccessException => (403, "Forbidden", "You are not authorized for this operation.", "authorization.forbidden"),
                KeyNotFoundException => (404, "Not found", "The requested resource was not found.", "resource.not_found"),
                DbUpdateConcurrencyException => (
                    409,
                    "Conflict",
                    "The resource was modified by another request.",
                    "database.concurrency_conflict"),
                DbUpdateException dbEx when IsConstraintConflict(dbEx) => (
                    409,
                    "Conflict",
                    "The operation conflicts with existing data.",
                    "database.constraint_conflict"),
                DbUpdateException => (500, "Internal server error", "A database error occurred.", "database.update_failed"),
                _ => (500, "Internal server error", "An unexpected error occurred.", "request.unhandled_exception")
            };

            var logLevel = status is >= 500 ? LogLevel.Error : LogLevel.Warning;
            var route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "unmatched";
            _logger.Log(
                logLevel,
                ex,
                "Request failed with {ErrorCode} ({ExceptionType}); responding with {StatusCode} for {HttpMethod} {RouteTemplate}",
                errorCode,
                ex.GetType().Name,
                status,
                context.Request.Method,
                route);

            if (context.Response.HasStarted)
            {
                throw;
            }

            context.Response.Clear();
            context.Response.StatusCode = status;
            context.Response.ContentType = "application/json";

            var payload = new { title = reason, detail = message, status };
            var json = JsonSerializer.Serialize(payload);

            await context.Response.WriteAsync(json);
        }
    }

    private static bool IsConstraintConflict(DbUpdateException exception)
        => exception.InnerException is SqliteException { SqliteErrorCode: 19 };
}
