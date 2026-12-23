using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Configurations;

public sealed class LeaseTenantConfiguration : IEntityTypeConfiguration<LeaseTenant>
{
    public void Configure(EntityTypeBuilder<LeaseTenant> builder)
    {
        builder.HasKey(lt => new { lt.LeaseId, lt.TenantId });
        builder.HasIndex(lt => new { lt.TenantId, lt.LeaseId });

        builder.HasOne(lt => lt.Lease)
            .WithMany(l => l.LeaseTenants)
            .HasForeignKey(lt => lt.LeaseId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(lt => lt.Tenant)
            .WithMany()
            .HasForeignKey(lt => lt.TenantId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
