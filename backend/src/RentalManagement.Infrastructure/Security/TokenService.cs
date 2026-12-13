using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Contracts;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Security;

public sealed class TokenService : ITokenService
{
    private readonly JwtOptions _jwt;
    private readonly TimeProvider _timeProvider;

    public TokenService(JwtOptions jwtOptions, TimeProvider timeProvider)
    {
        _jwt = jwtOptions ?? throw new ArgumentNullException(nameof(jwtOptions));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
    }

    public (string token, DateTime expiresAtUtc) CreateAccessToken(User user)
    {
        var handler = new JwtSecurityTokenHandler();
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_jwt.Key));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var expires = _timeProvider.GetUtcNow().UtcDateTime.AddMinutes(_jwt.AccessTokenMinutes);

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Username),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Role, user.Role.ToString()),
            new(ClaimNames.SecurityStamp, user.SecurityStamp)
        };

        var token = new JwtSecurityToken(
            issuer: _jwt.Issuer,
            audience: _jwt.Audience,
            claims: claims,
            expires: expires,
            signingCredentials: creds);

        return (handler.WriteToken(token), expires);
    }
}
