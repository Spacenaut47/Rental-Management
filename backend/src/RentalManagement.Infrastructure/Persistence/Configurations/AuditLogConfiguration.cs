using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Infrastructure.Persistence.Configurations;

public sealed class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> builder)
    {
        // Audit log: global chronological listing and entity-filtered listing.
        builder.HasIndex(a => a.AtUtc);
        builder.HasIndex(a => new { a.EntityName, a.AtUtc });
    }
}
