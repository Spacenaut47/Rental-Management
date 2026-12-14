using System.Text.RegularExpressions;

namespace RentalManagement.Api.Logging;

public static partial class ClientLogRedactor
{
    [GeneratedRegex(
        @"\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex BearerTokenPattern();

    [GeneratedRegex(
        @"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b",
        RegexOptions.CultureInvariant)]
    private static partial Regex JwtPattern();

    [GeneratedRegex(
        @"[""']?(password|passwd|access[_-]?token|refresh[_-]?token|token|secret|api[_-]?key|x-api-key|private[_-]?key|authorization|cookie|credential|jwt|session|security[_-]?stamp)\b[""']?(\s*[:=]\s*)(?:""(?:\\.|[^""\\])*""|'(?:\\.|[^'\\])*'|[^\s,;&]+)",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex SecretAssignmentPattern();

    [GeneratedRegex(
        @"([?&](?:password|passwd|access[_-]?token|refresh[_-]?token|token|secret|api[_-]?key|x-api-key|private[_-]?key|authorization|cookie|credential|jwt|session|security[_-]?stamp)=)[^&\s#]+",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex SecretQueryPattern();

    public static string Redact(string message)
    {
        var redacted = BearerTokenPattern().Replace(message, "$1 [REDACTED]");
        redacted = JwtPattern().Replace(redacted, "[REDACTED_TOKEN]");
        redacted = SecretAssignmentPattern().Replace(redacted, "$1$2[REDACTED]");
        return SecretQueryPattern().Replace(redacted, "$1[REDACTED]");
    }
}
