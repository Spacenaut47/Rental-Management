namespace RentalManagement.Application.Common;

public static class ExportEntities
{
    public static readonly IReadOnlySet<string> Supported = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "properties", "tenants", "units", "leases", "payments", "maintenance", "audit"
    };

    public static bool IsSupported(string? entity)
        => entity is not null && Supported.Contains(entity.Trim());

    public static string Normalize(string? entity)
    {
        if (!IsSupported(entity))
            throw new ArgumentException(
                "entity must be properties, tenants, units, leases, payments, maintenance, or audit.",
                nameof(entity));

        return entity!.Trim().ToLowerInvariant();
    }
}
