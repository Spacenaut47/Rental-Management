using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Configurations;

public sealed class IdempotencyRecordConfiguration : IEntityTypeConfiguration<IdempotencyRecord>
{
    public void Configure(EntityTypeBuilder<IdempotencyRecord> builder)
    {
        builder.HasIndex(r => new { r.Key, r.Actor, r.Endpoint }).IsUnique();

        builder.Property(r => r.Key).HasMaxLength(128).IsRequired();
        builder.Property(r => r.Actor).HasMaxLength(128).IsRequired();
        builder.Property(r => r.Endpoint).HasMaxLength(128).IsRequired();
        builder.Property(r => r.RequestHash).HasMaxLength(64).IsRequired();
        builder.Property(r => r.ResponseBody).IsRequired();
    }
}
