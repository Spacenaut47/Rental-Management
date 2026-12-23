namespace RentalManagement.Application.Dtos.Leases;

public class LeaseUpdateDto : LeaseCreateDto
{
    public bool IsActive { get; set; } = true;
    public Guid? ConcurrencyStamp { get; set; }
}
