using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Configurations;

public sealed class PaymentConfiguration : IEntityTypeConfiguration<Payment>
{
    public void Configure(EntityTypeBuilder<Payment> builder)
    {
        // Dashboard date-range payment aggregates (covering: PaidOnUtc + Amount).
        builder.HasIndex(p => new { p.PaidOnUtc, p.Amount });

        // Lease payment history ordered by PaidOnUtc (also backs the portal
        // payments join ordered by PaidOnUtc within each lease).
        builder.HasIndex(p => new { p.LeaseId, p.PaidOnUtc });

        builder.HasOne(p => p.Lease)
            .WithMany()
            .HasForeignKey(p => p.LeaseId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.Property(p => p.Amount).HasPrecision(18, 2);
    }
}
