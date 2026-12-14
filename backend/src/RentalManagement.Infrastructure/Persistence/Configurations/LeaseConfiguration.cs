using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Configurations;

public sealed class LeaseConfiguration : IEntityTypeConfiguration<Lease>
{
    public void Configure(EntityTypeBuilder<Lease> builder)
    {
        // Tenant lease history ordered by start date (portal leases).
        builder.HasIndex(l => new { l.TenantId, l.StartDateUtc });

        // Overlap and occupancy checks by unit.
        builder.HasIndex(l => new { l.UnitId, l.IsActive, l.StartDateUtc, l.EndDateUtc });

        builder.HasOne(l => l.Unit)
            .WithMany(u => u.Leases)
            .HasForeignKey(l => l.UnitId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(l => l.Tenant)
            .WithMany()
            .HasForeignKey(l => l.TenantId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.Property(l => l.MonthlyRent).HasPrecision(18, 2);
        builder.Property(l => l.SecurityDeposit).HasPrecision(18, 2);
    }
}
