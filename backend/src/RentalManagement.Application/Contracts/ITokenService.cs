using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Contracts;

public interface ITokenService
{
    (string token, DateTime expiresAtUtc) CreateAccessToken(User user);
    (string token, string tokenHash, DateTime expiresAtUtc) CreateRefreshToken();
    string HashRefreshToken(string token);
}
