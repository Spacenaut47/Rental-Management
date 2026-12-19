using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Queries;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services;

public class TenantPortalServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task RentSummary_StopsAccruing_WhenLeaseIsTerminatedEarly()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var db = database.Db;

        var monthStart = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc);
        var start = monthStart.AddMonths(-6);
        var scheduledEnd = start.AddYears(1);
        var terminatedAt = start.AddMonths(2).AddDays(14);
        var thirdMonth = start.AddMonths(2);
        var daysInThirdMonth = DateTime.DaysInMonth(thirdMonth.Year, thirdMonth.Month);
        var expectedProrated = Math.Round(
            1000m * 14 / daysInThirdMonth,
            2,
            MidpointRounding.AwayFromZero);

        db.Users.Add(new User
        {
            Id = 10,
            Username = "tenant",
            Email = "tenant@test.local",
            NormalizedUsername = "TENANT",
            NormalizedEmail = "TENANT@TEST.LOCAL",
            PasswordHash = "hash",
            LegacyPasswordHash = [],
            LegacyPasswordSalt = [],
            Role = RoleType.Tenant
        });
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Test Property",
            AddressLine1 = "1 Test Street",
            City = "Test City",
            State = "TS",
            Zip = "00000",
            Country = "Test"
        });
        db.Units.Add(new Unit
        {
            Id = 1,
            PropertyId = 1,
            UnitNumber = "1A",
            Bedrooms = 1,
            Bathrooms = 1,
            Rent = 1000m,
            SizeSqFt = 500
        });
        db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "Test",
            LastName = "Tenant",
            Email = "tenant@test.local",
            NormalizedEmail = "TENANT@TEST.LOCAL",
            UserId = 10
        });
        db.Leases.Add(new Lease
        {
            Id = 1,
            UnitId = 1,
            TenantId = 1,
            StartDateUtc = start,
            EndDateUtc = scheduledEnd,
            MonthlyRent = 1000m,
            SecurityDeposit = 1000m,
            IsActive = false,
            TerminatedAtUtc = terminatedAt
        });
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();

        var service = new TenantPortalService(
            new UserStore(db),
            new TenantStore(db),
            new LeaseStore(db),
            new UnitStore(db),
            new MaintenanceStore(db),
            new TenantPortalQueries(db),
            new UnitOfWork(db),
            new AuditLogWriter(db),
            new FixedTimeProvider(Now));

        var summaries = await service.GetRentSummaryAsync(10, cancellationToken);
        var summary = summaries.Single(s => s.LeaseId == 1);

        summary.Charges.Should().HaveCount(3);
        summary.TotalCharged.Should().Be(2000m + expectedProrated);
        summary.IsComplete.Should().BeTrue();
    }

    [Fact]
    public async Task MaintenanceAttachment_Upload_Succeeds_ForOwningTenant()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var db = database.Db;
        SeedTenantPortalAccount(db);
        db.MaintenanceRequests.Add(new MaintenanceRequest
        {
            Id = 5,
            PropertyId = 1,
            TenantId = 1,
            Title = "Leak"
        });
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();

        var service = CreateService(db);
        var created = await service.UploadMaintenanceAttachmentAsync(
            10,
            5,
            new MaintenanceAttachmentUploadDto
            {
                FileName = "photo.png",
                ContentType = "image/png",
                Content = PngBytes()
            },
            "tenant",
            cancellationToken);

        created.Should().NotBeNull();
        created!.FileName.Should().Be("photo.png");
        (await db.MaintenanceAttachments.AsNoTracking().CountAsync(cancellationToken)).Should().Be(1);
    }

    [Fact]
    public async Task MaintenanceAttachment_Upload_Throws_ForAnotherTenantsRequest()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var db = database.Db;
        SeedTenantPortalAccount(db);
        db.Tenants.Add(new Tenant
        {
            Id = 2,
            FirstName = "Other",
            LastName = "Tenant",
            Email = "other@test.local",
            NormalizedEmail = "OTHER@TEST.LOCAL"
        });
        db.MaintenanceRequests.Add(new MaintenanceRequest
        {
            Id = 6,
            PropertyId = 1,
            TenantId = 2,
            Title = "Someone else's request"
        });
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();

        var service = CreateService(db);
        var act = () => service.UploadMaintenanceAttachmentAsync(
            10,
            6,
            new MaintenanceAttachmentUploadDto
            {
                FileName = "photo.png",
                ContentType = "image/png",
                Content = PngBytes()
            },
            "tenant",
            cancellationToken);

        await act.Should().ThrowAsync<UnauthorizedAccessException>();
    }

    private static TenantPortalService CreateService(AppDbContext db) =>
        new(
            new UserStore(db),
            new TenantStore(db),
            new LeaseStore(db),
            new UnitStore(db),
            new MaintenanceStore(db),
            new TenantPortalQueries(db),
            new UnitOfWork(db),
            new AuditLogWriter(db),
            new FixedTimeProvider(Now));

    private static void SeedTenantPortalAccount(AppDbContext db)
    {
        db.Users.Add(new User
        {
            Id = 10,
            Username = "tenant",
            Email = "tenant@test.local",
            NormalizedUsername = "TENANT",
            NormalizedEmail = "TENANT@TEST.LOCAL",
            PasswordHash = "hash",
            LegacyPasswordHash = [],
            LegacyPasswordSalt = [],
            Role = RoleType.Tenant
        });
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Test Property",
            AddressLine1 = "1 Test Street",
            City = "Test City",
            State = "TS",
            Zip = "00000",
            Country = "Test"
        });
        db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "Test",
            LastName = "Tenant",
            Email = "tenant@test.local",
            NormalizedEmail = "TENANT@TEST.LOCAL",
            UserId = 10
        });
    }

    private static byte[] PngBytes()
    {
        var bytes = new byte[32];
        ((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).CopyTo(bytes);
        return bytes;
    }
}
