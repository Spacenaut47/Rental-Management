using RentalManagement.Application.Common;

namespace RentalManagement.Application.Dtos.Properties;

public class PropertyReadDto
{
    public int Id { get; set; }
    public string Code => EntityCodes.Property(Id);
    public required string Name { get; set; }
    public string? Description { get; set; }
    public required string AddressLine1 { get; set; }
    public string? AddressLine2 { get; set; }
    public required string City { get; set; }
    public required string State { get; set; }
    public required string Zip { get; set; }
    public required string Country { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}
