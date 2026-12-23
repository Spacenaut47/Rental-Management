namespace RentalManagement.Application.Common;

/// <summary>
/// Deterministic, human-readable display codes for core entities
/// (e.g. PROP-012, LSE-2041) derived from their primary key.
/// </summary>
public static class EntityCodes
{
    public static string Property(int id) => $"PROP-{id:D3}";
    public static string Unit(int id) => $"UNT-{id:D3}";
    public static string Tenant(int id) => $"TEN-{id:D3}";
    public static string Lease(int id) => $"LSE-{id:D3}";
    public static string Payment(int id) => $"PAY-{id:D3}";
    public static string Maintenance(int id) => $"MNT-{id:D3}";
    public static string Document(int id) => $"DOC-{id:D3}";
    public static string Invoice(int id) => $"INV-{id:D3}";
}
