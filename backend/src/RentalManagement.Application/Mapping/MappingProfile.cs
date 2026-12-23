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
        CreateMap<Unit, UnitReadDto>();
        CreateMap<UnitCreateDto, Unit>();
        CreateMap<UnitUpdateDto, Unit>()
            .ForMember(d => d.ConcurrencyStamp, o => o.Ignore());

        // Tenants
        CreateMap<Tenant, TenantReadDto>();
        CreateMap<TenantCreateDto, Tenant>();
        CreateMap<TenantUpdateDto, Tenant>();

        // Leases
        CreateMap<Lease, LeaseReadDto>()
            .ForMember(d => d.StoredIsActive, o => o.MapFrom(s => s.IsActive));
        CreateMap<LeaseCreateDto, Lease>()
            .ForMember(d => d.LeaseTenants, o => o.Ignore());
        CreateMap<LeaseUpdateDto, Lease>()
            .ForMember(d => d.LeaseTenants, o => o.Ignore())
            .ForMember(d => d.ConcurrencyStamp, o => o.Ignore());

        // Payments
        CreateMap<Payment, PaymentReadDto>();
        CreateMap<PaymentCreateDto, Payment>();
        CreateMap<PaymentUpdateDto, Payment>();

        // Maintenance
        CreateMap<MaintenanceRequest, MaintenanceReadDto>();
        CreateMap<MaintenanceCreateDto, MaintenanceRequest>();
        CreateMap<MaintenanceUpdateDto, MaintenanceRequest>();
        CreateMap<MaintenanceAttachment, MaintenanceAttachmentDto>();

        // Audit
        CreateMap<AuditLog, AuditLogReadDto>();
    }
}
