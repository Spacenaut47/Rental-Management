using RentalManagement.Application.Contracts;

namespace RentalManagement.Api.Workers;

/// <summary>
/// Periodically expires lease agreements whose signing window has elapsed.
/// Running this off-request keeps GET endpoints read-only while still
/// guaranteeing that expired agreements are cleaned up without a visitor.
/// </summary>
public sealed class LeaseAgreementExpiryWorker : BackgroundService
{
    private static readonly TimeSpan SweepInterval = TimeSpan.FromMinutes(1);

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<LeaseAgreementExpiryWorker> _logger;

    public LeaseAgreementExpiryWorker(
        IServiceScopeFactory scopeFactory,
        ILogger<LeaseAgreementExpiryWorker> logger)
    {
        _scopeFactory = scopeFactory ?? throw new ArgumentNullException(nameof(scopeFactory));
        _logger = logger ?? throw new ArgumentNullException(nameof(logger));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(SweepInterval);

        while (!stoppingToken.IsCancellationRequested)
        {
            await SweepAsync(stoppingToken);

            try
            {
                if (!await timer.WaitForNextTickAsync(stoppingToken))
                    break;
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private async Task SweepAsync(CancellationToken cancellationToken)
    {
        try
        {
            // A scope per sweep gives the processor a fresh DbContext and
            // avoids holding one open for the lifetime of the worker.
            using var scope = _scopeFactory.CreateScope();
            var processor = scope.ServiceProvider.GetRequiredService<ILeaseAgreementExpiryProcessor>();
            var expired = await processor.ProcessAsync(cancellationToken);

            if (expired > 0)
            {
                _logger.LogInformation(
                    "Expired {AgreementCount} pending lease agreement(s) after their signing window.",
                    expired);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // Normal shutdown.
        }
        catch (Exception exception)
        {
            // A failed sweep must not kill the worker; the next tick retries.
            _logger.LogError(exception, "Lease agreement expiry sweep failed.");
        }
    }
}
