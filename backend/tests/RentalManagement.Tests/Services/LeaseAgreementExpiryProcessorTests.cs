using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Persistence.Stores;
using Xunit;

namespace RentalManagement.Tests.Services;

/// <summary>
/// Direct tests for the background expiry sweep logic previously only covered
/// indirectly through HTTP integration tests. Uses real SQLite so the
/// status-guarded bulk update and transaction rollback are exercised for real.
/// </summary>
public class LeaseAgreementExpiryProcessorTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
    private static readonly DateTime NowUtc = Now.UtcDateTime;

    [Fact]
    public async Task ProcessAsync_ExpiresOnlyPendingAgreementsPastTheirWindow()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var db = database.Db;
        await SeedAgreementsAsync(db, cancellationToken);

        var processor = CreateProcessor(db);

        var expired = await processor.ProcessAsync(cancellationToken);

        expired.Should().Be(2, "the past-due and exactly-at-boundary pending agreements");

        var agreements = await db.LeaseAgreements
            .AsNoTracking()
            .OrderBy(a => a.Id)
            .ToListAsync(cancellationToken);
        agreements.Single(a => a.Id == 1).Status.Should().Be(LeaseAgreementStatus.Expired);
        agreements.Single(a => a.Id == 1).UpdatedAtUtc.Should().Be(NowUtc);
        agreements.Single(a => a.Id == 2).Status.Should().Be(LeaseAgreementStatus.Expired);
        agreements.Single(a => a.Id == 2).UpdatedAtUtc.Should().Be(NowUtc,
            "the boundary (ExpiresAtUtc == now) counts as expired");
        agreements.Single(a => a.Id == 3).Status.Should().Be(LeaseAgreementStatus.PendingSignature,
            "still inside its signing window");
        agreements.Single(a => a.Id == 4).Status.Should().Be(LeaseAgreementStatus.PendingSignature,
            "no expiry set");
        agreements.Single(a => a.Id == 5).Status.Should().Be(LeaseAgreementStatus.Draft,
            "drafts are not pending signature");
        agreements.Single(a => a.Id == 6).Status.Should().Be(LeaseAgreementStatus.Signed,
            "signed agreements are immutable");
        agreements.Single(a => a.Id == 7).Status.Should().Be(LeaseAgreementStatus.Void);

        var audits = await db.AuditLogs
            .AsNoTracking()
            .OrderBy(a => a.EntityId)
            .ToListAsync(cancellationToken);
        audits.Should().HaveCount(2);
        audits.Should().OnlyContain(a =>
            a.Actor == "system" &&
            a.Action == "Expired" &&
            a.EntityName == nameof(LeaseAgreement) &&
            a.Details == "Signing window expired");
        audits.Select(a => a.EntityId).Should().Equal(1, 2);
    }

    [Fact]
    public async Task ProcessAsync_IsIdempotent_OnSecondRun()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var db = database.Db;
        await SeedAgreementsAsync(db, cancellationToken);
        var processor = CreateProcessor(db);

        (await processor.ProcessAsync(cancellationToken)).Should().Be(2);
        (await processor.ProcessAsync(cancellationToken)).Should().Be(0,
            "already-expired agreements must not transition or audit twice");

        (await db.AuditLogs
            .AsNoTracking()
            .CountAsync(cancellationToken)).Should().Be(2);
    }

    [Fact]
    public async Task ProcessAsync_ReturnsZero_WhenNothingIsExpired()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var db = database.Db;
        await SeedAgreementsAsync(db, cancellationToken);

        // Move "now" before every window closes.
        var processor = CreateProcessor(db, Now.AddDays(-60));

        (await processor.ProcessAsync(cancellationToken)).Should().Be(0);
        (await db.AuditLogs
            .AsNoTracking()
            .CountAsync(cancellationToken)).Should().Be(0);
        (await db.LeaseAgreements.AsNoTracking().CountAsync(a =>
            a.Status == LeaseAgreementStatus.Expired, cancellationToken)).Should().Be(0);
    }

    [Fact]
    public async Task ProcessAsync_RollsBackExpiries_WhenAuditWriteFails()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var database = await SqliteTestDatabase.CreateAsync(cancellationToken);
        var db = database.Db;
        await SeedAgreementsAsync(db, cancellationToken);
        var processor = CreateProcessor(db, Now, FailingAuditWriter());

        var act = () => processor.ProcessAsync(cancellationToken);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("audit unavailable");
        db.ChangeTracker.Clear();
        (await db.LeaseAgreements.AsNoTracking().CountAsync(a =>
            a.Status == LeaseAgreementStatus.Expired, cancellationToken)).Should().Be(0,
            "the bulk status update and audit writes share one transaction");
    }

    [Fact]
    public async Task ProcessAsync_AuditsOnlyAgreementsActuallyTransitioned()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        var store = new Mock<ILeaseAgreementStore>();
        store.Setup(s => s.GetExpiredPendingIdsAsync(NowUtc, It.IsAny<CancellationToken>()))
            .ReturnsAsync([10, 11]);
        // Simulate agreement 10 being signed concurrently so only 11 expires.
        store.Setup(s => s.MarkExpiredAsync(
                It.IsAny<IReadOnlyCollection<int>>(),
                NowUtc,
                It.IsAny<CancellationToken>()))
            .ReturnsAsync([11]);

        var auditedIds = new List<int?>();
        var audit = new Mock<IAuditLogWriter>();
        audit.Setup(a => a.AddAsync(
                "system",
                "Expired",
                nameof(LeaseAgreement),
                It.IsAny<int?>(),
                "Signing window expired",
                It.IsAny<CancellationToken>()))
            .Callback<string, string, string, int?, string?, CancellationToken>((_, _, _, id, _, _) => auditedIds.Add(id))
            .Returns(Task.CompletedTask);

        var uow = new Mock<IUnitOfWork>();
        uow.Setup(u => u.ExecuteInTransactionAsync(
                It.IsAny<Func<CancellationToken, Task<int>>>(),
                It.IsAny<CancellationToken>()))
            .Returns<Func<CancellationToken, Task<int>>, CancellationToken>((op, ct) => op(ct));
        uow.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(1);

        var processor = new LeaseAgreementExpiryProcessor(
            store.Object,
            audit.Object,
            uow.Object,
            new FixedTimeProvider(Now));

        var expired = await processor.ProcessAsync(cancellationToken);

        expired.Should().Be(1);
        auditedIds.Should().Equal(11);
    }

    private static LeaseAgreementExpiryProcessor CreateProcessor(
        AppDbContext db,
        DateTimeOffset? now = null,
        IAuditLogWriter? audit = null) =>
        new(
            new LeaseAgreementStore(db),
            audit ?? new AuditLogWriter(db),
            new UnitOfWork(db),
            new FixedTimeProvider(now ?? Now));

    private static IAuditLogWriter FailingAuditWriter()
    {
        var audit = new Mock<IAuditLogWriter>();
        audit.Setup(a => a.AddAsync(
                It.IsAny<string>(),
                It.IsAny<string>(),
                It.IsAny<string>(),
                It.IsAny<int?>(),
                It.IsAny<string?>(),
                It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("audit unavailable"));
        return audit.Object;
    }

    private static async Task SeedAgreementsAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "Property",
            AddressLine1 = "1 Main St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US"
        });
        db.Units.Add(new Unit { Id = 1, PropertyId = 1, UnitNumber = "101" });
        db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "Test",
            LastName = "Tenant",
            Email = "tenant@test.com",
            NormalizedEmail = "TENANT@TEST.COM"
        });
        db.Leases.Add(new Lease
        {
            Id = 1,
            UnitId = 1,

            StartDateUtc = NowUtc.AddDays(-30),
            EndDateUtc = NowUtc.AddDays(335)
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        await db.SaveChangesAsync(cancellationToken);

        db.LeaseAgreements.AddRange(
            Agreement(id: 1, status: LeaseAgreementStatus.PendingSignature, expiresAtUtc: NowUtc.AddDays(-1)),
            Agreement(id: 2, status: LeaseAgreementStatus.PendingSignature, expiresAtUtc: NowUtc),
            Agreement(id: 3, status: LeaseAgreementStatus.PendingSignature, expiresAtUtc: NowUtc.AddDays(1)),
            Agreement(id: 4, status: LeaseAgreementStatus.PendingSignature, expiresAtUtc: null),
            Agreement(id: 5, status: LeaseAgreementStatus.Draft, expiresAtUtc: NowUtc.AddDays(-1)),
            Agreement(id: 6, status: LeaseAgreementStatus.Signed, expiresAtUtc: NowUtc.AddDays(-1)),
            Agreement(id: 7, status: LeaseAgreementStatus.Void, expiresAtUtc: NowUtc.AddDays(-1)));
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();
    }

    private static LeaseAgreement Agreement(
        int id,
        LeaseAgreementStatus status,
        DateTime? expiresAtUtc) =>
        new()
        {
            Id = id,
            LeaseId = 1,
            TenantId = 1,
            PropertyId = 1,
            UnitId = 1,
            Version = id,
            Status = status,
            ExpiresAtUtc = expiresAtUtc,
            PropertyName = "Property",
            PropertyAddressLine1 = "1 Main St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US",
            UnitNumber = "101",
            TenantName = "Test Tenant",
            TenantEmail = "tenant@test.com",
            StartDateUtc = NowUtc.AddDays(-30),
            EndDateUtc = NowUtc.AddDays(335),
            MonthlyRent = 1000m,
            SecurityDeposit = 1000m,
            TermsText = "Standard terms",
            Content = [1, 2, 3],
            ContentSha256 = "abc",
            CreatedBy = "admin",
            CreatedAtUtc = NowUtc.AddDays(-31)
        };
}
