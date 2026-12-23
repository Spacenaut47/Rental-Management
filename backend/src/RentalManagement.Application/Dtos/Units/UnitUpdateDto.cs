namespace RentalManagement.Application.Dtos.Units;

public class UnitUpdateDto : UnitCreateDto
{
    public Guid? ConcurrencyStamp { get; set; }
}
