namespace backend.Services.Interfaces;

public interface IAccountRecoveryService
{
    Task RequestResetAsync(string emailOrUsername);
    Task ResetPasswordAsync(string token, string newPassword);
}
