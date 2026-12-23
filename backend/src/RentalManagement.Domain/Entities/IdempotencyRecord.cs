namespace RentalManagement.Domain.Entities;

public class IdempotencyRecord
{
    public int Id { get; set; }
    public required string Key { get; set; }
    public required string Actor { get; set; }
    public required string Endpoint { get; set; }
    public required string RequestHash { get; set; }
    public int StatusCode { get; set; }
    public required string ResponseBody { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
