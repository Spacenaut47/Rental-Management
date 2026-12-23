using RentalManagement.Application.Common;

namespace RentalManagement.Application.Dtos.Units;

public class UnitReadDto
{
    public int Id { get; set; }
    public string Code => EntityCodes.Unit(Id);
    public int PropertyId { get; set; }
    public string? PropertyName { get; set; }
    public required string UnitNumber { get; set; }
    public int Bedrooms { get; set; }
    public int Bathrooms { get; set; }
    public decimal Rent { get; set; }
    public int SizeSqFt { get; set; }
    public bool IsOccupied { get; set; }
    public Guid ConcurrencyStamp { get; set; }
}
