using System.Text;
using FluentAssertions;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Dtos.Exports;
using RentalManagement.Domain.Entities;
using RentalManagement.Domain.Enums;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Infrastructure.Services;
using Xunit;

namespace RentalManagement.Tests.Services;

public class ExportServiceUnitTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task ExportAsync_ExportsAllMatchingRows_AndIgnoresRequestedPaging()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        SeedProperties(db, 205);

        var (fileName, content) = await ExportTextAsync(
            CreateService(db),
            "properties",
            new ExportQuery { Page = 99, PageSize = 1 },
            TestContext.Current.CancellationToken);

        fileName.Should().Be("properties-20261213.csv");
        content.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Should().HaveCount(206);
        content.Should().Contain("Property 205");
        content.Should().Contain("Property 1,");
    }

    [Fact]
    public async Task ExportAsync_ThrowsForUnsupportedEntity()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);

        Func<Task> act = () => ExportTextAsync(
            CreateService(database.Db), "users", new ExportQuery());

        await act.Should().ThrowAsync<ArgumentException>();
    }

    [Theory]
    [InlineData("=SUM(A1)")]
    [InlineData("+1")]
    [InlineData("-1")]
    [InlineData("@cmd")]
    [InlineData("  =SUM(A1)")]
    [InlineData("\t=SUM(A1)")]
    [InlineData("\r\n=cmd")]
    [InlineData(" \t +1+1")]
    [InlineData("\n@cmd")]
    [InlineData("\u0001=evil")]
    [InlineData("   -2+3")]
    [InlineData("  @cmd")]
    [InlineData("\tfoo")]
    [InlineData("\r\nfoo")]
    public async Task ExportAsync_NeutralizesSpreadsheetFormulaPrefixes(string name)
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperties(database.Db, 1);
        database.Db.Properties.Single().Name = name;
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var (_, content) = await ExportTextAsync(
            CreateService(database.Db), "properties", new ExportQuery(),
            TestContext.Current.CancellationToken);

        content.Should().Contain($"'{name}");
    }

    [Theory]
    [InlineData("Regular name")]
    [InlineData("  leading space text")]
    [InlineData("2024-01-01")]
    [InlineData("a=b")]
    [InlineData("|Property A")]
    [InlineData("+")]
    public async Task ExportAsync_PreservesLegitimateValues(string name)
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperties(database.Db, 1);
        database.Db.Properties.Single().Name = name;
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var (_, content) = await ExportTextAsync(
            CreateService(database.Db), "properties", new ExportQuery(),
            TestContext.Current.CancellationToken);

        if (name == "+")
        {
            content.Should().Contain("'+");
        }
        else
        {
            content.Should().Contain(name);
            content.Should().NotContain($"'{name}");
        }
    }

    [Fact]
    public async Task ExportAsync_QuotesFieldsContainingCommasAndQuotes()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperties(database.Db, 1);
        database.Db.Properties.Single().Name = "Oak, \"Prime\"";
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var (_, content) = await ExportTextAsync(
            CreateService(database.Db), "properties", new ExportQuery(),
            TestContext.Current.CancellationToken);

        content.Should().Contain("\"Oak, \"\"Prime\"\"\"");
    }

    [Fact]
    public async Task ExportAsync_DoesNotEscapeNegativeNumbers()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedGraph(database.Db);
        database.Db.Units.Single().Rent = -100.50m;
        await database.Db.SaveChangesAsync(TestContext.Current.CancellationToken);
        database.Db.ChangeTracker.Clear();

        var (_, content) = await ExportTextAsync(
            CreateService(database.Db), "units", new ExportQuery(),
            TestContext.Current.CancellationToken);

        // SQLite stores decimals as REAL, so the trailing zero is not preserved.
        content.Should().Contain(",-100.5,");
        content.Should().NotContain("'-100.5");
    }

    [Theory]
    [InlineData("properties")]
    [InlineData("tenants")]
    [InlineData("units")]
    [InlineData("leases")]
    [InlineData("maintenance")]
    [InlineData("audit")]
    [InlineData("payments")]
    public async Task ExportAsync_Throws_WhenRowsExceedConfiguredLimit(string entity)
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedGraph(database.Db);
        SeedSixRows(database.Db, entity);

        using var output = new MemoryStream();
        Func<Task> act = () => CreateService(database.Db, maxRows: 5)
            .ExportAsync(entity, new ExportQuery(), output);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("*maximum permitted row count of 5*");
        output.Length.Should().Be(0, "nothing should be written when the limit is exceeded");
    }

    [Fact]
    public async Task ExportAsync_Payments_PagesInBoundedBatches()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        var db = database.Db;
        SeedGraph(db);
        db.Payments.RemoveRange(db.Payments);
        for (var i = 1; i <= 250; i++)
        {
            db.Payments.Add(new Payment
            {
                Id = i,
                LeaseId = 1,
                PaidOnUtc = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddDays(i),
                Amount = i,
                Reference = $"REF-{i}"
            });
        }
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var (_, content) = await ExportTextAsync(
            CreateService(db), "payments", new ExportQuery(),
            TestContext.Current.CancellationToken);

        var lines = content.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        lines.Should().HaveCount(251);
        // Default ordering is newest payment first.
        lines[1].Should().StartWith("250,");
        lines[250].Should().StartWith("1,");
    }

    [Fact]
    public async Task ExportAsync_Payments_Throws_WhenRowsExceedConfiguredLimit()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedGraph(database.Db);
        SeedSixRows(database.Db, "payments");

        using var output = new MemoryStream();
        Func<Task> act = () => CreateService(database.Db, maxRows: 5)
            .ExportAsync("payments", new ExportQuery(), output);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("*maximum permitted row count of 5*");
        output.Length.Should().Be(0);
    }

    [Fact]
    public async Task ExportAsync_Throws_WhenCancelledBeforeStart()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperties(database.Db, 1);
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        using var output = new MemoryStream();

        Func<Task> act = () => CreateService(database.Db)
            .ExportAsync("properties", new ExportQuery(), output, cts.Token);

        await act.Should().ThrowAsync<OperationCanceledException>();
        output.Length.Should().Be(0);
    }

    [Fact]
    public async Task ExportAsync_StopsStreaming_WhenCancelledMidStream()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperties(database.Db, 400);
        using var cts = new CancellationTokenSource();
        using var output = new CancelingStream(cts, cancelAfterBytes: 1024);

        Func<Task> act = () => CreateService(database.Db)
            .ExportAsync("properties", new ExportQuery(), output, cts.Token);

        await act.Should().ThrowAsync<OperationCanceledException>();
    }

    [Fact]
    public async Task ExportAsync_CompletesInsideACommittedTransaction()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperties(database.Db, 3);

        var (_, content) = await ExportTextAsync(
            CreateService(database.Db), "properties", new ExportQuery(),
            TestContext.Current.CancellationToken);

        content.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Should().HaveCount(4);
        database.Db.Database.CurrentTransaction.Should().BeNull();
    }

    [Fact]
    public async Task ExportAsync_DoesNotLeaveTransactionOpen_WhenExportFails()
    {
        await using var database = await SqliteTestDatabase.CreateAsync(TestContext.Current.CancellationToken);
        SeedProperties(database.Db, 1);

        using var output = new MemoryStream();
        Func<Task> act = () => CreateService(database.Db)
            .ExportAsync("properties", new ExportQuery { SortBy = "nope" }, output);

        await act.Should().ThrowAsync<ArgumentException>();
        database.Db.Database.CurrentTransaction.Should().BeNull();
        output.Length.Should().Be(0);
    }

    private static ExportService CreateService(AppDbContext db, int? maxRows = null) =>
        new(
            db,
            new UnitOfWork(db),
            new FixedTimeProvider(Now),
            new ExportOptions { MaxRows = maxRows ?? 10_000 });

    private static async Task<(string FileName, string Content)> ExportTextAsync(
        ExportService service,
        string entity,
        ExportQuery query,
        CancellationToken cancellationToken = default)
    {
        using var output = new MemoryStream();
        var fileName = await service.ExportAsync(entity, query, output, cancellationToken);
        return (fileName, Encoding.UTF8.GetString(output.ToArray()));
    }

    private static void SeedProperties(AppDbContext db, int count)
    {
        for (var i = 1; i <= count; i++)
        {
            db.Properties.Add(new Property
            {
                Id = i,
                Name = $"Property {i}",
                AddressLine1 = "1 Main St",
                City = "City",
                State = "ST",
                Zip = "00000",
                Country = "US",
                CreatedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMinutes(i)
            });
        }

        db.SaveChanges();
        db.ChangeTracker.Clear();
    }

    private static void SeedGraph(AppDbContext db)
    {
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "P1",
            AddressLine1 = "1 Main St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US",
            CreatedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)
        });
        db.Units.Add(new Unit { Id = 1, PropertyId = 1, UnitNumber = "1A", Rent = 1000m });
        db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "Test",
            LastName = "Tenant",
            Email = "t@test.local",
            NormalizedEmail = "T@TEST.LOCAL"
        });
        db.Leases.Add(new Lease
        {
            Id = 1,
            UnitId = 1,

            StartDateUtc = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            EndDateUtc = new DateTime(2027, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            MonthlyRent = 1000m,
            CreatedAtUtc = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)
        ,
            LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
        });
        db.Payments.Add(new Payment
        {
            Id = 1,
            LeaseId = 1,
            PaidOnUtc = new DateTime(2026, 1, 2, 0, 0, 0, DateTimeKind.Utc),
            Amount = 100m,
            Reference = "REF-1"
        });

        db.SaveChanges();
        db.ChangeTracker.Clear();
    }

    private static void SeedSixRows(AppDbContext db, string entity)
    {
        for (var i = 1; i <= 6; i++)
        {
            switch (entity)
            {
                case "properties":
                    db.Properties.Add(new Property
                    {
                        Id = 100 + i,
                        Name = $"Extra {i}",
                        AddressLine1 = "2 Main St",
                        City = "City",
                        State = "ST",
                        Zip = "00000",
                        Country = "US"
                    });
                    break;
                case "tenants":
                    db.Tenants.Add(new Tenant
                    {
                        Id = 100 + i,
                        FirstName = "Extra",
                        LastName = $"Tenant {i}",
                        Email = $"extra{i}@test.local",
                        NormalizedEmail = $"EXTRA{i}@TEST.LOCAL"
                    });
                    break;
                case "units":
                    db.Units.Add(new Unit
                    {
                        Id = 100 + i,
                        PropertyId = 1,
                        UnitNumber = $"X-{i}"
                    });
                    break;
                case "leases":
                    db.Leases.Add(new Lease
                    {
                        Id = 100 + i,
                        UnitId = 1,

                        StartDateUtc = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
                        EndDateUtc = new DateTime(2026, 6, 1, 0, 0, 0, DateTimeKind.Utc)
                    ,
                        LeaseTenants = [new LeaseTenant { TenantId = 1, Role = LeaseTenantRole.Primary }]
                    });
                    break;
                case "maintenance":
                    db.MaintenanceRequests.Add(new MaintenanceRequest
                    {
                        Id = 100 + i,
                        PropertyId = 1,
                        Title = $"Request {i}",
                        Priority = MaintenancePriority.Medium,
                        Status = MaintenanceStatus.Open
                    });
                    break;
                case "audit":
                    db.AuditLogs.Add(new AuditLog
                    {
                        Id = 100 + i,
                        Actor = "tester",
                        Action = "Created",
                        EntityName = "Property"
                    });
                    break;
                case "payments":
                    db.Payments.Add(new Payment
                    {
                        Id = 100 + i,
                        LeaseId = 1,
                        PaidOnUtc = new DateTime(2026, 2, 1, 0, 0, 0, DateTimeKind.Utc),
                        Amount = i
                    });
                    break;
            }
        }

        db.SaveChanges();
        db.ChangeTracker.Clear();
    }

    /// <summary>
    /// Cancels the token once enough bytes have been flushed, simulating a
    /// client that disconnects while a large export is streaming.
    /// </summary>
    private sealed class CancelingStream(CancellationTokenSource cts, int cancelAfterBytes) : Stream
    {
        private readonly MemoryStream _inner = new();

        public override bool CanRead => false;
        public override bool CanSeek => false;
        public override bool CanWrite => true;
        public override long Length => _inner.Length;
        public override long Position
        {
            get => _inner.Position;
            set => _inner.Position = value;
        }

        public override void Flush() => _inner.Flush();

        public override Task FlushAsync(CancellationToken cancellationToken) =>
            _inner.FlushAsync(cancellationToken);

        public override int Read(byte[] buffer, int offset, int count) =>
            throw new NotSupportedException();

        public override long Seek(long offset, SeekOrigin origin) =>
            throw new NotSupportedException();

        public override void SetLength(long value) =>
            throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count)
        {
            _inner.Write(buffer, offset, count);
            if (_inner.Length >= cancelAfterBytes && !cts.IsCancellationRequested)
                cts.Cancel();
        }

        public override async ValueTask WriteAsync(
            ReadOnlyMemory<byte> buffer,
            CancellationToken cancellationToken = default)
        {
            await _inner.WriteAsync(buffer, cancellationToken);
            if (_inner.Length >= cancelAfterBytes && !cts.IsCancellationRequested)
                cts.Cancel();
        }

        public override Task WriteAsync(
            byte[] buffer,
            int offset,
            int count,
            CancellationToken cancellationToken) =>
            WriteAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

        protected override void Dispose(bool disposing)
        {
            if (disposing) _inner.Dispose();
            base.Dispose(disposing);
        }
    }
}
