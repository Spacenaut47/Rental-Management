using backend.Dtos.Search;

namespace backend.Services.Interfaces;

public interface ISearchService
{
    Task<IReadOnlyList<GlobalSearchResultDto>> SearchAsync(string? query, CancellationToken cancellationToken = default);
}
