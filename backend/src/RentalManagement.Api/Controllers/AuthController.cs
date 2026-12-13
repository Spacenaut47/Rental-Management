using RentalManagement.Application.Dtos.Auth;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Contracts;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Security.Cryptography;
using System.Security.Claims;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly IUnitOfWork _uow;
    private readonly IPasswordHasher _hasher;
    private readonly ITokenService _tokenService;
    private readonly IValidator<LoginRequest> _loginValidator;
    private readonly IValidator<ForgotPasswordRequest> _forgotPasswordValidator;
    private readonly IValidator<ResetPasswordRequest> _resetPasswordValidator;
    private readonly IAccountRecoveryService _recovery;

    public AuthController(
        IUnitOfWork uow,
        IPasswordHasher hasher,
        ITokenService tokenService,
        IValidator<LoginRequest> loginValidator,
        IValidator<ForgotPasswordRequest> forgotPasswordValidator,
        IValidator<ResetPasswordRequest> resetPasswordValidator,
        IAccountRecoveryService recovery)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _hasher = hasher ?? throw new ArgumentNullException(nameof(hasher));
        _tokenService = tokenService ?? throw new ArgumentNullException(nameof(tokenService));
        _loginValidator = loginValidator ?? throw new ArgumentNullException(nameof(loginValidator));
        _forgotPasswordValidator = forgotPasswordValidator
            ?? throw new ArgumentNullException(nameof(forgotPasswordValidator));
        _resetPasswordValidator = resetPasswordValidator
            ?? throw new ArgumentNullException(nameof(resetPasswordValidator));
        _recovery = recovery ?? throw new ArgumentNullException(nameof(recovery));
    }

    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public IActionResult Register()
        => StatusCode(
            StatusCodes.Status403Forbidden,
            new
            {
                message = "Public registration is disabled. Tenants must accept a staff invitation.",
                detail = "Public registration is disabled. Tenants must accept a staff invitation."
            });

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

    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordRequest request)
    {
        var validation = await _forgotPasswordValidator.ValidateAsync(request);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        await _recovery.RequestResetAsync(request.EmailOrUsername);

        // The same response is returned whether or not an account matched.
        return Accepted(new
        {
            message = "If an account matches, a password reset link has been sent."
        });
    }

    [HttpPost("reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest request)
    {
        var validation = await _resetPasswordValidator.ValidateAsync(request);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        await _recovery.ResetPasswordAsync(request.Token, request.NewPassword);
        return NoContent();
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
