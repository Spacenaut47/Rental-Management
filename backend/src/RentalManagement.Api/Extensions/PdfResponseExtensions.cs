using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace RentalManagement.Api.Extensions;

internal static class PdfResponseExtensions
{
    public static IActionResult FileWithCaching(
        this ControllerBase controller,
        byte[] content,
        string fileName,
        string contentSha256,
        bool isImmutable)
    {
        controller.Response.Headers.CacheControl = isImmutable
            ? "private, max-age=3600"
            : "private, no-cache";

        if (!string.IsNullOrWhiteSpace(contentSha256))
        {
            var etag = $"\"{contentSha256}\"";
            controller.Response.Headers.ETag = etag;

            if (MatchesIfNoneMatch(controller.Request.Headers.IfNoneMatch, etag))
                return controller.StatusCode(StatusCodes.Status304NotModified);
        }

        return controller.File(content, "application/pdf", fileName);
    }

    private static bool MatchesIfNoneMatch(
        Microsoft.Extensions.Primitives.StringValues headerValues,
        string etag)
    {
        foreach (var raw in headerValues)
        {
            if (string.IsNullOrWhiteSpace(raw))
                continue;

            foreach (var candidate in raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (candidate == "*")
                    return true;

                var normalized = candidate.StartsWith("W/", StringComparison.Ordinal)
                    ? candidate[2..].Trim()
                    : candidate;

                if (string.Equals(normalized, etag, StringComparison.Ordinal))
                    return true;
            }
        }

        return false;
    }
}
