using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Configurations;

public sealed class RentInvoiceConfiguration : IEntityTypeConfiguration<RentInvoice>
{
    public void Configure(EntityTypeBuilder<RentInvoice> builder)
    {
        builder.HasIndex(ri => new { ri.LeaseId, ri.DueDate, ri.Status });

        builder.HasOne(ri => ri.Lease)
            .WithMany(l => l.Invoices)
            .HasForeignKey(ri => ri.LeaseId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.Property(ri => ri.Amount).HasPrecision(18, 2);
        builder.Property(ri => ri.Description).HasMaxLength(500);
        builder.Property(ri => ri.ConcurrencyStamp).IsConcurrencyToken();
    }
}
