using AutoMapper;
using RentalManagement.Domain.Entities;
using RentalManagement.Application.Dtos.Audit;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Application.Dtos.Units;
using RentalManagement.Application.Dtos.Tenants;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Dtos.Maintenance;

namespace RentalManagement.Application.Mapping;

public class MappingProfile : Profile
{
    public MappingProfile()
    {
        // Properties
        CreateMap<Property, PropertyReadDto>();
        CreateMap<PropertyCreateDto, Property>();
        CreateMap<PropertyUpdateDto, Property>();

        // Units
        CreateMap<Unit, UnitReadDto>()
            .ForMember(d => d.IsOccupied, o => o.MapFrom(s =>
                s.Leases.Any(l => l.IsActive && l.StartDateUtc <= DateTime.UtcNow && l.EndDateUtc > DateTime.UtcNow)));
        CreateMap<UnitCreateDto, Unit>().ForMember(d => d.IsOccupied, o => o.Ignore());
        CreateMap<UnitUpdateDto, Unit>().ForMember(d => d.IsOccupied, o => o.Ignore());

        // Tenants
        CreateMap<Tenant, TenantReadDto>();
        CreateMap<TenantCreateDto, Tenant>();
        CreateMap<TenantUpdateDto, Tenant>();

        // Leases
        CreateMap<Lease, LeaseReadDto>()
            .ForMember(d => d.IsActive, o => o.MapFrom(s =>
                s.IsActive && s.StartDateUtc <= DateTime.UtcNow && s.EndDateUtc > DateTime.UtcNow))
            .ForMember(d => d.StoredIsActive, o => o.MapFrom(s => s.IsActive));
        CreateMap<LeaseCreateDto, Lease>();
        CreateMap<LeaseUpdateDto, Lease>();

        // Payments
        CreateMap<Payment, PaymentReadDto>();
        CreateMap<PaymentCreateDto, Payment>();
        CreateMap<PaymentUpdateDto, Payment>();

        // Maintenance
        CreateMap<MaintenanceRequest, MaintenanceReadDto>();
        CreateMap<MaintenanceCreateDto, MaintenanceRequest>();
        CreateMap<MaintenanceUpdateDto, MaintenanceRequest>();

        // Audit
        CreateMap<AuditLog, AuditLogReadDto>();
    }
}
