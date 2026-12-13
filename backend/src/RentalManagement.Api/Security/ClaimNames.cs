namespace RentalManagement.Api.Security;

/// <summary>
/// Custom claim types used by the application. Custom URIs are left untouched
/// by the JWT handler's inbound claim type mapping.
/// </summary>
public static class ClaimNames
{
    public const string SecurityStamp = "urn:rental-management:security-stamp";
}
