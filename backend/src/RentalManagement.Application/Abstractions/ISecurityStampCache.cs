namespace RentalManagement.Application.Abstractions;

/// <summary>
/// Short-lived cache mapping user IDs to their current security stamp so
/// JWT bearer validation does not query the database on every request.
/// </summary>
public interface ISecurityStampCache
{
    bool TryGet(int userId, out string? stamp);
    void Set(int userId, string? stamp);
    void Invalidate(int userId);
}
