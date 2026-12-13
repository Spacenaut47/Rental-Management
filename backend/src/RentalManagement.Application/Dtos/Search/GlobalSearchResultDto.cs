namespace RentalManagement.Application.Dtos.Search;

public sealed class GlobalSearchResultDto
{
    public string EntityType { get; init; } = string.Empty;
    public int Id { get; init; }
    public string Title { get; init; } = string.Empty;
    public string Subtitle { get; init; } = string.Empty;
    public string Href { get; init; } = string.Empty;
}
