namespace RentalManagement.Application.Abstractions;

public sealed class AccountRecoveryOptions
{
    public int LifetimeMinutes { get; set; } = 60;
}

public sealed class TenantInvitationOptions
{
    public int LifetimeHours { get; set; } = 168;
}

public sealed class LeaseAgreementOptions
{
    public int SigningWindowDays { get; set; } = 30;
}

public sealed class PortalOptions
{
    public string BaseUrl { get; set; } = "http://localhost:5173";
}

public static class ClaimNames
{
    public const string SecurityStamp = "security_stamp";
}
