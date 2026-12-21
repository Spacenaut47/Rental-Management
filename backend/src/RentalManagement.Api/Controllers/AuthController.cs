using System.Security.Claims;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using RentalManagement.Api.Security;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Auth;

namespace RentalManagement.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly IAuthService _auth;
    private readonly IValidator<LoginRequest> _loginValidator;
    private readonly IValidator<ForgotPasswordRequest> _forgotPasswordValidator;
    private readonly IValidator<ResetPasswordRequest> _resetPasswordValidator;
    private readonly IAccountRecoveryService _recovery;
    private readonly IHostEnvironment _environment;

    public AuthController(
        IAuthService auth,
        IValidator<LoginRequest> loginValidator,
        IValidator<ForgotPasswordRequest> forgotPasswordValidator,
        IValidator<ResetPasswordRequest> resetPasswordValidator,
        IAccountRecoveryService recovery,
        IHostEnvironment environment)
    {
        _auth = auth ?? throw new ArgumentNullException(nameof(auth));
        _loginValidator = loginValidator ?? throw new ArgumentNullException(nameof(loginValidator));
        _forgotPasswordValidator = forgotPasswordValidator
            ?? throw new ArgumentNullException(nameof(forgotPasswordValidator));
        _resetPasswordValidator = resetPasswordValidator
            ?? throw new ArgumentNullException(nameof(resetPasswordValidator));
        _recovery = recovery ?? throw new ArgumentNullException(nameof(recovery));
        _environment = environment ?? throw new ArgumentNullException(nameof(environment));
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
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<AuthResponse>> Login(
        LoginRequest request,
        CancellationToken cancellationToken)
    {
        var validation = await _loginValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
            return BadRequest(validation.Errors);

        var session = await _auth.LoginAsync(
            request.UsernameOrEmail,
            request.Password,
            cancellationToken);

        if (session is null)
        {
            return Unauthorized(new { message = "Invalid credentials.", detail = "Invalid credentials." });
        }

        AuthCookies.AppendRefreshToken(
            Response,
            session.RefreshToken,
            session.RefreshTokenExpiresAtUtc,
            _environment);

        return Ok(session.Response);
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    [EnableRateLimiting("refresh")]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<AuthResponse>> Refresh(CancellationToken cancellationToken)
    {
        if (!Request.Cookies.TryGetValue(AuthCookies.RefreshTokenCookieName, out var refreshToken) ||
            string.IsNullOrWhiteSpace(refreshToken))
        {
            AuthCookies.DeleteRefreshToken(Response, _environment);
            return Unauthorized(new
            {
                message = "Refresh token is invalid or expired.",
                detail = "Refresh token is invalid or expired."
            });
        }

        var session = await _auth.RefreshAsync(refreshToken, cancellationToken);
        if (session is null)
        {
            AuthCookies.DeleteRefreshToken(Response, _environment);
            return Unauthorized(new
            {
                message = "Refresh token is invalid or expired.",
                detail = "Refresh token is invalid or expired."
            });
        }

        AuthCookies.AppendRefreshToken(
            Response,
            session.RefreshToken,
            session.RefreshTokenExpiresAtUtc,
            _environment);

        return Ok(session.Response);
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Logout(CancellationToken cancellationToken)
    {
        if (Request.Cookies.TryGetValue(AuthCookies.RefreshTokenCookieName, out var refreshToken) &&
            !string.IsNullOrWhiteSpace(refreshToken))
        {
            await _auth.LogoutAsync(refreshToken, cancellationToken);
        }

        AuthCookies.DeleteRefreshToken(Response, _environment);
        return NoContent();
    }

    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ForgotPassword(
        ForgotPasswordRequest request,
        CancellationToken cancellationToken = default)
    {
        var validation = await _forgotPasswordValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        await _recovery.RequestResetAsync(request.EmailOrUsername, cancellationToken);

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
    public async Task<IActionResult> ResetPassword(
        ResetPasswordRequest request,
        CancellationToken cancellationToken = default)
    {
        var validation = await _resetPasswordValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid) return BadRequest(validation.Errors);

        await _recovery.ResetPasswordAsync(request.Token, request.NewPassword, cancellationToken);
        return NoContent();
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> Me(CancellationToken cancellationToken)
    {
        var idClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        if (string.IsNullOrWhiteSpace(idClaim) || !int.TryParse(idClaim, out var userId))
            return Unauthorized();

        var user = await _auth.GetCurrentUserAsync(userId, cancellationToken);
        if (user is null) return Unauthorized();

        return Ok(user);
    }
}
