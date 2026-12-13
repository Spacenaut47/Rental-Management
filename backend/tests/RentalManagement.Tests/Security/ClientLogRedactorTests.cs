using RentalManagement.Api.Logging;

namespace RentalManagement.Tests.Security;

public sealed class ClientLogRedactorTests
{
    [Fact]
    public void RedactsCredentialAssignmentsBearerTokensAndQuerySecrets()
    {
        const string message =
            "password='pass value' token=abc123 Authorization: Bearer abc.def https://example.test/?api_key=xyz";

        var result = ClientLogRedactor.Redact(message);

        Assert.DoesNotContain("pass value", result);
        Assert.DoesNotContain("abc.def", result);
        Assert.DoesNotContain("xyz", result);
        Assert.Contains("password=[REDACTED]", result);
        Assert.Contains("Authorization: [REDACTED]", result);
        Assert.Contains("api_key=[REDACTED]", result);
        Assert.Equal("Bearer [REDACTED]", ClientLogRedactor.Redact("Bearer abc.def"));
        Assert.DoesNotContain("json-secret", ClientLogRedactor.Redact("{\"password\":\"json-secret\"}"));
    }
}
