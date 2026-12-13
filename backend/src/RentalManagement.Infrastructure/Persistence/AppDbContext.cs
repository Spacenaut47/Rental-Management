using RentalManagement.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace RentalManagement.Infrastructure.Persistence;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<User> Users { get; set; } = null!;
    public DbSet<Property> Properties { get; set; } = null!;
    public DbSet<Unit> Units { get; set; } = null!;
    public DbSet<Tenant> Tenants { get; set; } = null!;
    public DbSet<Lease> Leases { get; set; } = null!;
    public DbSet<Payment> Payments { get; set; } = null!;
    public DbSet<MaintenanceRequest> MaintenanceRequests { get; set; } = null!;
    public DbSet<TenantInvitation> TenantInvitations { get; set; } = null!;
    public DbSet<PasswordResetToken> PasswordResetTokens { get; set; } = null!;
    public DbSet<LeaseAgreement> LeaseAgreements { get; set; } = null!;
    public DbSet<AuditLog> AuditLogs { get; set; } = null!;

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<User>()
            .HasIndex(u => u.NormalizedUsername)
            .IsUnique();
        modelBuilder.Entity<User>()
            .HasIndex(u => u.NormalizedEmail)
            .IsUnique();

        modelBuilder.Entity<Property>()
            .Property(p => p.Name)
            .HasMaxLength(200);

        modelBuilder.Entity<Unit>()
            .HasIndex(u => new { u.PropertyId, u.UnitNumber })
            .IsUnique();

        modelBuilder.Entity<Unit>()
            .HasOne(u => u.Property)
            .WithMany(p => p.Units)
            .HasForeignKey(u => u.PropertyId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<Tenant>()
            .HasIndex(t => t.NormalizedEmail)
            .IsUnique();

        // A tenant can be linked to at most one user account, and a user to at
        // most one tenant. The link stays null until an invitation is accepted.
        modelBuilder.Entity<Tenant>()
            .HasIndex(t => t.UserId)
            .IsUnique();

        modelBuilder.Entity<Tenant>()
            .HasOne(t => t.User)
            .WithOne()
            .HasForeignKey<Tenant>(t => t.UserId)
            .OnDelete(DeleteBehavior.SetNull);

        modelBuilder.Entity<TenantInvitation>()
            .HasIndex(i => i.TokenHash)
            .IsUnique();

        modelBuilder.Entity<TenantInvitation>()
            .HasIndex(i => i.TenantId);

        modelBuilder.Entity<TenantInvitation>()
            .Property(i => i.Email)
            .HasMaxLength(200);

        modelBuilder.Entity<TenantInvitation>()
            .HasOne(i => i.Tenant)
            .WithMany()
            .HasForeignKey(i => i.TenantId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<PasswordResetToken>()
            .HasIndex(t => t.TokenHash)
            .IsUnique();

        modelBuilder.Entity<PasswordResetToken>()
            .HasIndex(t => t.UserId);

        // Lease agreements: central listing filters (property/tenant/lease +
        // status) are always newest-first; tenant portal lists by tenant.
        modelBuilder.Entity<LeaseAgreement>()
            .HasIndex(a => new { a.TenantId, a.CreatedAtUtc });

        modelBuilder.Entity<LeaseAgreement>()
            .HasIndex(a => new { a.LeaseId, a.CreatedAtUtc });

        modelBuilder.Entity<LeaseAgreement>()
            .HasIndex(a => new { a.PropertyId, a.CreatedAtUtc });

        modelBuilder.Entity<LeaseAgreement>()
            .HasIndex(a => new { a.Status, a.ExpiresAtUtc });

        modelBuilder.Entity<LeaseAgreement>()
            .Property(a => a.PropertyName)
            .HasMaxLength(200);

        modelBuilder.Entity<LeaseAgreement>()
            .Property(a => a.TenantName)
            .HasMaxLength(200);

        modelBuilder.Entity<LeaseAgreement>()
            .Property(a => a.TenantEmail)
            .HasMaxLength(200);

        // Restrict deletes so agreement history survives lease/party changes.
        modelBuilder.Entity<LeaseAgreement>()
            .HasOne(a => a.Lease)
            .WithMany()
            .HasForeignKey(a => a.LeaseId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<LeaseAgreement>()
            .HasOne(a => a.Tenant)
            .WithMany()
            .HasForeignKey(a => a.TenantId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<LeaseAgreement>()
            .HasOne(a => a.Property)
            .WithMany()
            .HasForeignKey(a => a.PropertyId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<LeaseAgreement>()
            .HasOne(a => a.Unit)
            .WithMany()
            .HasForeignKey(a => a.UnitId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<PasswordResetToken>()
            .HasOne(t => t.User)
            .WithMany()
            .HasForeignKey(t => t.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Lease>()
            .HasOne(l => l.Unit)
            .WithMany(u => u.Leases)
            .HasForeignKey(l => l.UnitId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<Lease>()
            .HasOne(l => l.Tenant)
            .WithMany()
            .HasForeignKey(l => l.TenantId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<Payment>()
            .HasOne(p => p.Lease)
            .WithMany()
            .HasForeignKey(p => p.LeaseId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<MaintenanceRequest>()
            .HasIndex(m => new { m.PropertyId, m.UnitId, m.TenantId });

        // ----- Query indexes (each mirrors an actual service query pattern) -----
        // Dashboard date-range payment aggregates (covering: PaidOnUtc + Amount).
        modelBuilder.Entity<Payment>()
            .HasIndex(p => new { p.PaidOnUtc, p.Amount });

        // Lease payment history ordered by PaidOnUtc (also backs the portal
        // payments join ordered by PaidOnUtc within each lease).
        modelBuilder.Entity<Payment>()
            .HasIndex(p => new { p.LeaseId, p.PaidOnUtc });

        // Tenant lease history ordered by start date (portal leases).
        modelBuilder.Entity<Lease>()
            .HasIndex(l => new { l.TenantId, l.StartDateUtc });

        // Tenant maintenance history and property-filtered lists, both
        // newest-first by CreatedAtUtc.
        modelBuilder.Entity<MaintenanceRequest>()
            .HasIndex(m => new { m.TenantId, m.CreatedAtUtc });

        modelBuilder.Entity<MaintenanceRequest>()
            .HasIndex(m => new { m.PropertyId, m.CreatedAtUtc });

        // Audit log: global chronological listing and entity-filtered listing.
        modelBuilder.Entity<AuditLog>()
            .HasIndex(a => a.AtUtc);

        modelBuilder.Entity<AuditLog>()
            .HasIndex(a => new { a.EntityName, a.AtUtc });

        modelBuilder.Entity<MaintenanceRequest>()
            .HasOne(m => m.Property)
            .WithMany()
            .HasForeignKey(m => m.PropertyId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<MaintenanceRequest>()
            .HasOne(m => m.Unit)
            .WithMany()
            .HasForeignKey(m => m.UnitId)
            .OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<MaintenanceRequest>()
            .HasOne(m => m.Tenant)
            .WithMany()
            .HasForeignKey(m => m.TenantId)
            .OnDelete(DeleteBehavior.Restrict);

        // ----- Decimal precision for currency/amount fields -----
        // Use decimal(18,2) as a sensible default for monetary values (adjust if you need more precision)
        modelBuilder.Entity<Unit>()
            .Property(u => u.Rent)
            .HasPrecision(18, 2);

        modelBuilder.Entity<Lease>()
            .Property(l => l.MonthlyRent)
            .HasPrecision(18, 2);

        modelBuilder.Entity<Lease>()
            .Property(l => l.SecurityDeposit)
            .HasPrecision(18, 2);

        modelBuilder.Entity<Payment>()
            .Property(p => p.Amount)
            .HasPrecision(18, 2);
    }
}
