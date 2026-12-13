using System.Security.Cryptography;
using RentalManagement.Application.Abstractions;
using Xunit;

namespace RentalManagement.Tests.Security;

public sealed class PasswordHasherTests
{
    private readonly PasswordHasher _hasher = new();

    [Fact]
    public void HashPassword_UsesArgon2idAndVerifiesOnlyTheCorrectPassword()
    {
        var encodedHash = _hasher.HashPassword("CorrectHorseBattery9!");

        Assert.StartsWith("$argon2id$", encodedHash);
        Assert.True(_hasher.VerifyPassword("CorrectHorseBattery9!", encodedHash));
        Assert.False(_hasher.VerifyPassword("WrongPassword9!", encodedHash));
    }

    [Fact]
    public void VerifyLegacyPassword_AcceptsExistingPbkdf2Format()
    {
        const string password = "LegacyPassword9!";
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(
            password,
            salt,
            100_000,
            HashAlgorithmName.SHA256,
            32);

        Assert.True(_hasher.VerifyLegacyPassword(password, hash, salt));
        Assert.False(_hasher.VerifyLegacyPassword("WrongPassword9!", hash, salt));
        Assert.False(_hasher.VerifyLegacyPassword(password, hash, salt[..^1]));
    }

    [Theory]
    [InlineData("not-a-password-hash")]
    [InlineData("$argon2id$not-a-valid-hash")]
    public void VerifyPassword_RejectsMalformedEncodedHash(string encodedHash)
    {
        Assert.False(_hasher.VerifyPassword("SomePassword9!", encodedHash));
    }
}
