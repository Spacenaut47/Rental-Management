namespace RentalManagement.Application.Abstractions;

public interface IPasswordHasher
{
    string HashPassword(string password);
    bool VerifyPassword(string password, string encodedHash);
    bool VerifyLegacyPassword(string password, byte[] storedHash, byte[] storedSalt);
}
