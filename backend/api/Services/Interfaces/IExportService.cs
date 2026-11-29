using backend.Dtos.Exports;

namespace backend.Services.Interfaces;

public interface IExportService
{
    Task<ExportResult> ExportAsync(string entity, ExportQuery query, CancellationToken cancellationToken = default);
}
