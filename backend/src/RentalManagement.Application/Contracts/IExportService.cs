using RentalManagement.Application.Dtos.Exports;

namespace RentalManagement.Application.Contracts;

public interface IExportService
{
    /// <summary>
    /// Streams the CSV export to <paramref name="output"/> one page at a time
    /// within a single database transaction snapshot and returns the suggested
    /// download file name. Throws <see cref="InvalidOperationException"/> when
    /// the matching rows exceed the configured <c>Exports:MaxRows</c> limit,
    /// before anything is written.
    /// </summary>
    Task<string> ExportAsync(
        string entity,
        ExportQuery query,
        Stream output,
        CancellationToken cancellationToken = default);
}
