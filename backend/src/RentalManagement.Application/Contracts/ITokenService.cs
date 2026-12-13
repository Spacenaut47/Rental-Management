using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Contracts;

public interface ITokenService
{
    (string token, DateTime expiresAtUtc) CreateAccessToken(User user);
}
