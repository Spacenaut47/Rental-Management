using RentalManagement.Application.Dtos.Search;

namespace RentalManagement.Application.Contracts;

public interface ISearchService
{
    Task<IReadOnlyList<GlobalSearchResultDto>> SearchAsync(string? query, CancellationToken cancellationToken = default);
}
