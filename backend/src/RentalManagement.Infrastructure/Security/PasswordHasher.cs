using System.Security.Cryptography;
using System.Text;
using Isopoh.Cryptography.Argon2;
using RentalManagement.Application.Abstractions;

namespace RentalManagement.Infrastructure.Security;

public sealed class PasswordHasher : IPasswordHasher
{
    private const int SaltSize = 16;
    private const int HashSize = 32;
    private const int MemoryCostKiB = 19 * 1024;
    private const int TimeCost = 2;
    private const int LegacyIterations = 100_000;
    private const int LegacyHashSize = 32;
    private const int LegacySaltSize = 16;

    public string HashPassword(string password)
    {
        ArgumentNullException.ThrowIfNull(password);

        var passwordBytes = Encoding.UTF8.GetBytes(password);
        var salt = RandomNumberGenerator.GetBytes(SaltSize);
        try
        {
            return Argon2.Hash(new Argon2Config
            {
                Type = Argon2Type.HybridAddressing,
                Version = Argon2Version.Nineteen,
                TimeCost = TimeCost,
                MemoryCost = MemoryCostKiB,
                Lanes = 1,
                Threads = 1,
                Password = passwordBytes,
                Salt = salt,
                HashLength = HashSize,
                ClearPassword = true,
            });
        }
        finally
        {
            CryptographicOperations.ZeroMemory(passwordBytes);
        }
    }

    public bool VerifyPassword(string password, string encodedHash)
    {
        ArgumentNullException.ThrowIfNull(password);
        if (string.IsNullOrWhiteSpace(encodedHash))
        {
            return false;
        }

        var passwordBytes = Encoding.UTF8.GetBytes(password);
        try
        {
            return Argon2.Verify(encodedHash, passwordBytes);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(passwordBytes);
        }
    }

    public bool VerifyLegacyPassword(string password, byte[] storedHash, byte[] storedSalt)
    {
        ArgumentNullException.ThrowIfNull(password);
        ArgumentNullException.ThrowIfNull(storedHash);
        ArgumentNullException.ThrowIfNull(storedSalt);
        if (storedHash.Length != LegacyHashSize || storedSalt.Length != LegacySaltSize)
        {
            return false;
        }

        var computed = Rfc2898DeriveBytes.Pbkdf2(
            password,
            storedSalt,
            LegacyIterations,
            HashAlgorithmName.SHA256,
            LegacyHashSize);
        try
        {
            return CryptographicOperations.FixedTimeEquals(computed, storedHash);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(computed);
        }
    }
}
