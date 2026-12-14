using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Configurations;

public sealed class LeaseAgreementConfiguration : IEntityTypeConfiguration<LeaseAgreement>
{
    public void Configure(EntityTypeBuilder<LeaseAgreement> builder)
    {
        // Lease agreements: central listing filters (property/tenant/lease +
        // status) are always newest-first; tenant portal lists by tenant.
        builder.HasIndex(a => new { a.TenantId, a.CreatedAtUtc });
        builder.HasIndex(a => new { a.LeaseId, a.CreatedAtUtc });
        builder.HasIndex(a => new { a.PropertyId, a.CreatedAtUtc });
        builder.HasIndex(a => new { a.Status, a.ExpiresAtUtc });
        builder.HasIndex(a => new { a.LeaseId, a.Version }).IsUnique();

        builder.Property(a => a.MonthlyRent).HasPrecision(18, 2);
        builder.Property(a => a.SecurityDeposit).HasPrecision(18, 2);

        builder.Property(a => a.PropertyName).HasMaxLength(200);
        // First + space + last name (each up to 100 characters).
        builder.Property(a => a.TenantName).HasMaxLength(205);
        builder.Property(a => a.TenantEmail).HasMaxLength(200);

        // Restrict deletes so agreement history survives lease/party changes.
        builder.HasOne(a => a.Lease)
            .WithMany()
            .HasForeignKey(a => a.LeaseId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(a => a.Tenant)
            .WithMany()
            .HasForeignKey(a => a.TenantId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(a => a.Property)
            .WithMany()
            .HasForeignKey(a => a.PropertyId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(a => a.Unit)
            .WithMany()
            .HasForeignKey(a => a.UnitId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
