namespace RentalManagement.Application.Dtos.Common;

public sealed class PagedQuery
{
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
    public string? Search { get; set; }
    public string? SortBy { get; set; }
    public string? SortDir { get; set; }

    public PagedQuery Normalize()
    {
        Page = Math.Max(1, Page);
        PageSize = Math.Clamp(PageSize, 1, 200);
        Search = string.IsNullOrWhiteSpace(Search) ? null : Search.Trim();
        SortBy = string.IsNullOrWhiteSpace(SortBy) ? null : SortBy.Trim();
        SortDir = string.IsNullOrWhiteSpace(SortDir) ? null : SortDir.Trim().ToLowerInvariant();

        if (SortDir is not (null or "asc" or "desc"))
            throw new ArgumentException("sortDir must be 'asc' or 'desc'.");

        return this;
    }
}
