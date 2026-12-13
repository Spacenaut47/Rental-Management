namespace RentalManagement.Application.Contracts;

/// <summary>
/// Background expiry processing for pending lease agreements. It is invoked
/// only by the hosted worker; GET endpoints never mutate agreement state.
/// </summary>
public interface ILeaseAgreementExpiryProcessor
{
    Task<int> ProcessAsync(CancellationToken cancellationToken = default);
}
