using backend.Domain.Entities;
using backend.Domain.Enums;
using backend.Dtos.Auth;
using backend.Repositories.Interfaces;
using backend.Services.Auth;
using backend.Services.Interfaces;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.RateLimiting;
using System.Security.Cryptography;
using System.Security.Claims;

namespace backend.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly IUnitOfWork _uow;
    private readonly IPasswordHasher _hasher;
    private readonly ITokenService _tokenService;
    private readonly IValidator<RegisterRequest> _registerValidator;
    private readonly IValidator<LoginRequest> _loginValidator;

    public AuthController(
        IUnitOfWork uow,
        IPasswordHasher hasher,
        ITokenService tokenService,
        IValidator<RegisterRequest> registerValidator,
        IValidator<LoginRequest> loginValidator)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _hasher = hasher ?? throw new ArgumentNullException(nameof(hasher));
        _tokenService = tokenService ?? throw new ArgumentNullException(nameof(tokenService));
        _registerValidator = registerValidator ?? throw new ArgumentNullException(nameof(registerValidator));
        _loginValidator = loginValidator ?? throw new ArgumentNullException(nameof(loginValidator));
    }

    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<AuthResponse>> Register(RegisterRequest request, CancellationToken cancellationToken)
    {
        var validation = await _registerValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
            return BadRequest(validation.Errors);

        var userRepo = _uow.Users;
        var username = request.Username.Trim();
        var email = request.Email.Trim();
        var normalizedUsername = username.ToUpperInvariant();
        var normalizedEmail = email.ToUpperInvariant();

        if ((await userRepo.FindAsync(u => u.NormalizedUsername == normalizedUsername, cancellationToken)).Any())
            return Conflict(new { message = "Username already exists.", detail = "Username already exists." });

        if ((await userRepo.FindAsync(u => u.NormalizedEmail == normalizedEmail, cancellationToken)).Any())
            return Conflict(new { message = "Email already exists.", detail = "Email already exists." });

        var user = new User
        {
            Username = username,
            Email = email,
            NormalizedUsername = normalizedUsername,
            NormalizedEmail = normalizedEmail,
            PasswordHash = _hasher.HashPassword(request.Password),
            LegacyPasswordHash = [],
            LegacyPasswordSalt = [],
            // Public self-registration always creates a tenant account.
            // Privileged accounts must be provisioned by an administrator.
            Role = RoleType.Tenant
        };

        await userRepo.AddAsync(user, cancellationToken);
        await _uow.SaveChangesAsync(cancellationToken);

        var (token, expires) = _tokenService.CreateAccessToken(user);

        return Ok(new AuthResponse
        {
            AccessToken = token,
            ExpiresAtUtc = expires,
            UserId = user.Id,
            Username = user.Username,
            Email = user.Email,
            Role = user.Role
        });
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest request, CancellationToken cancellationToken)
    {
        var validation = await _loginValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
            return BadRequest(validation.Errors);

        var userRepo = _uow.Users;
        var normalizedIdentifier = request.UsernameOrEmail.Trim().ToUpperInvariant();
        var user = (await userRepo.FindAsync(u =>
                u.NormalizedUsername == normalizedIdentifier || u.NormalizedEmail == normalizedIdentifier,
                cancellationToken))
            .FirstOrDefault();

        if (user is null)
            return Unauthorized(new { message = "Invalid credentials.", detail = "Invalid credentials." });

        if (user.LegacyPasswordHash.Length > 0 || user.LegacyPasswordSalt.Length > 0)
        {
            if (!_hasher.VerifyLegacyPassword(
                    request.Password,
                    user.LegacyPasswordHash,
                    user.LegacyPasswordSalt))
            {
                return Unauthorized(new { message = "Invalid credentials.", detail = "Invalid credentials." });
            }

            var upgradedHash = _hasher.HashPassword(request.Password);
            CryptographicOperations.ZeroMemory(user.LegacyPasswordHash);
            CryptographicOperations.ZeroMemory(user.LegacyPasswordSalt);
            user.PasswordHash = upgradedHash;
            user.LegacyPasswordHash = [];
            user.LegacyPasswordSalt = [];
            _uow.Users.Update(user);
            await _uow.SaveChangesAsync(cancellationToken);
        }
        else if (!_hasher.VerifyPassword(request.Password, user.PasswordHash))
        {
            return Unauthorized(new { message = "Invalid credentials.", detail = "Invalid credentials." });
        }

        var (token, expires) = _tokenService.CreateAccessToken(user);

        return Ok(new AuthResponse
        {
            AccessToken = token,
            ExpiresAtUtc = expires,
            UserId = user.Id,
            Username = user.Username,
            Email = user.Email,
            Role = user.Role
        });
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> Me(CancellationToken cancellationToken)
    {
        var idClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        if (string.IsNullOrWhiteSpace(idClaim) || !int.TryParse(idClaim, out var userId))
            return Unauthorized();

        var user = await _uow.Users.GetByIdAsync(userId, cancellationToken);
        if (user is null) return Unauthorized();

        return Ok(new
        {
            user.Id,
            user.Username,
            user.Email,
            user.Role,
            user.CreatedAt
        });
    }
}
