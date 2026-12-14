using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Configurations;

public sealed class MaintenanceRequestConfiguration : IEntityTypeConfiguration<MaintenanceRequest>
{
    public void Configure(EntityTypeBuilder<MaintenanceRequest> builder)
    {
        builder.HasIndex(m => new { m.PropertyId, m.UnitId, m.TenantId });

        // Tenant maintenance history and property-filtered lists, both
        // newest-first by CreatedAtUtc.
        builder.HasIndex(m => new { m.TenantId, m.CreatedAtUtc });
        builder.HasIndex(m => new { m.PropertyId, m.CreatedAtUtc });

        // Dashboard status counts.
        builder.HasIndex(m => m.Status);

        builder.HasOne(m => m.Property)
            .WithMany()
            .HasForeignKey(m => m.PropertyId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(m => m.Unit)
            .WithMany()
            .HasForeignKey(m => m.UnitId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(m => m.Tenant)
            .WithMany()
            .HasForeignKey(m => m.TenantId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
