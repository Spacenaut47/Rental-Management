namespace RentalManagement.Application.Contracts;

public interface IAccountRecoveryService
{
    Task RequestResetAsync(string emailOrUsername, CancellationToken cancellationToken = default);
    Task ResetPasswordAsync(string token, string newPassword, CancellationToken cancellationToken = default);
}
