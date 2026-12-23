using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Configurations;

public sealed class PaymentAllocationConfiguration : IEntityTypeConfiguration<PaymentAllocation>
{
    public void Configure(EntityTypeBuilder<PaymentAllocation> builder)
    {
        builder.HasIndex(pa => new { pa.PaymentId, pa.RentInvoiceId });

        builder.HasOne(pa => pa.Payment)
            .WithMany(p => p.Allocations)
            .HasForeignKey(pa => pa.PaymentId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(pa => pa.RentInvoice)
            .WithMany(ri => ri.Allocations)
            .HasForeignKey(pa => pa.RentInvoiceId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.Property(pa => pa.Amount).HasPrecision(18, 2);
    }
}
