using System.Text;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Domain.Entities;
using RentalManagement.Application.Dtos.Audit;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Exports;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Application.Dtos.Tenants;
using RentalManagement.Application.Dtos.Units;
using RentalManagement.Infrastructure.Persistence;
using RentalManagement.Application.Persistence;
using RentalManagement.Application.Services;
using RentalManagement.Application.Contracts;
using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Configuration;
using System.Data;
using Moq;
using Xunit;

namespace RentalManagement.Tests.Services;

public class ExportServiceUnitTests
{
    private readonly Mock<IUnitOfWork> _uow = new();
    private readonly Mock<IPropertyService> _properties = new();
    private readonly Mock<ITenantService> _tenants = new();
    private readonly Mock<IUnitService> _units = new();
    private readonly Mock<ILeaseService> _leases = new();
    private readonly Mock<IPaymentService> _payments = new();
    private readonly Mock<IMaintenanceService> _maintenance = new();
    private readonly Mock<IAuditLogService> _audit = new();

    [Fact]
    public async Task ExportAsync_ExportsAllMatchingRows_AndIgnoresRequestedPaging()
    {
        const int total = 205;
        var observedPaging = new List<(int Page, int PageSize, int? KnownTotal)>();
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
            .Callback<PagedQuery, CancellationToken, int?>((paging, _, knownTotal) =>
                observedPaging.Add((paging.Page, paging.PageSize, knownTotal)))
            .ReturnsAsync((PagedQuery paging, CancellationToken _, int? _) =>
            {
                var items = Enumerable.Range(1, total)
                    .Skip((paging.Page - 1) * paging.PageSize)
                    .Take(paging.PageSize)
                    .Select(i => new PropertyReadDto
                    {
                        Id = i,
                        Name = $"Property {i}",
                        AddressLine1 = "1 Main St",
                        City = "City",
                        State = "ST",
                        Zip = "00000",
                        Country = "US"
                    })
                    .ToList();
                return new PagedResult<PropertyReadDto>
                {
                    Items = items,
                    Page = paging.Page,
                    PageSize = paging.PageSize,
                    Total = total
                };
            });

        var (fileName, content) = await ExportTextAsync(CreateService(), "properties", new ExportQuery { Page = 99, PageSize = 1 }, TestContext.Current.CancellationToken);

        fileName.Should().MatchRegex(@"^properties-\d{8}\.csv$");
        content.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Should().HaveCount(total + 1);
        // The total is counted on the first page only; later pages reuse it.
        observedPaging.Should().Equal((1, 200, null), (2, 200, total));
    }

    [Fact]
    public async Task ExportAsync_ThrowsForUnsupportedEntity()
    {
        Func<Task> act = () => ExportTextAsync(CreateService(), "users", new ExportQuery());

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
    [InlineData("=evil")]
    [InlineData("   -2+3")]
    [InlineData("＝SUM(A1)")]
    [InlineData("＋1")]
    [InlineData("－1")]
    [InlineData("＠cmd")]
    [InlineData("\t＝SUM(A1)")]
    [InlineData("  ＠cmd")]
    public async Task ExportAsync_NeutralizesSpreadsheetFormulaPrefixes(string name)
    {
        SetupSingleProperty(name);

        var (_, content) = await ExportTextAsync(CreateService(), "properties", new ExportQuery(), TestContext.Current.CancellationToken);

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
        SetupSingleProperty(name);

        var (_, content) = await ExportTextAsync(CreateService(), "properties", new ExportQuery(), TestContext.Current.CancellationToken);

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
        SetupSingleProperty("Oak, \"Prime\"");

        var (_, content) = await ExportTextAsync(CreateService(), "properties", new ExportQuery(), TestContext.Current.CancellationToken);

        content.Should().Contain("\"Oak, \"\"Prime\"\"\"");
    }

    [Fact]
    public async Task ExportAsync_DoesNotEscapeNegativeNumbers()
    {
        _units.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<int?>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
            .ReturnsAsync(new PagedResult<UnitReadDto>
            {
                Items =
                [
                    new UnitReadDto
                    {
                        Id = 1,
                        PropertyId = 1,
                        UnitNumber = "A1",
                        Rent = -100.50m
                    }
                ],
                Total = 1
            });

        var (_, content) = await ExportTextAsync(CreateService(), "units", new ExportQuery(), TestContext.Current.CancellationToken);

        content.Should().Contain(",-100.50,");
        content.Should().NotContain("'-100.50");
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
        SetupEntityWithTotal(entity, total: 6);

        using var output = new MemoryStream();
        Func<Task> act = () => CreateService(maxRows: 5)
            .ExportAsync(entity, new ExportQuery { LeaseId = 4 }, output);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("*maximum permitted row count of 5*");
        output.Length.Should().Be(0, "nothing should be written when the limit is exceeded");
    }

    [Fact]
    public async Task ExportAsync_PaymentsWithoutLease_PagesInBoundedBatches()
    {
        var db = CreatePaymentsContext(count: 250);
        _uow.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));

        var (_, content) = await ExportTextAsync(CreateService(), "payments", new ExportQuery(), TestContext.Current.CancellationToken);

        var lines = content.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        lines.Should().HaveCount(251);
        // Default ordering is newest payment first.
        lines[1].Should().StartWith("250,");
        lines[250].Should().StartWith("1,");
    }

    [Fact]
    public async Task ExportAsync_PaymentsWithoutLease_Throws_WhenRowsExceedConfiguredLimit()
    {
        var db = CreatePaymentsContext(count: 6);
        _uow.Setup(u => u.GetRepository<Payment>()).Returns(new GenericRepository<Payment>(db));

        using var output = new MemoryStream();
        Func<Task> act = () => CreateService(maxRows: 5)
            .ExportAsync("payments", new ExportQuery(), output);

        await act.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("*maximum permitted row count of 5*");
        output.Length.Should().Be(0);
    }

    [Fact]
    public async Task ExportAsync_Throws_WhenCancelledBeforeStart()
    {
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        using var output = new MemoryStream();

        Func<Task> act = () => CreateService().ExportAsync("properties", new ExportQuery(), output, cts.Token);

        await act.Should().ThrowAsync<OperationCanceledException>();
        output.Length.Should().Be(0);
    }

    [Fact]
    public async Task ExportAsync_StopsStreaming_WhenCancelledBetweenPages()
    {
        const int total = 400;
        using var cts = new CancellationTokenSource();
        var calls = 0;
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
            .ReturnsAsync((PagedQuery paging, CancellationToken _, int? _) =>
            {
                calls++;
                if (calls == 2)
                    cts.Cancel();

                var items = Enumerable.Range(1, total)
                    .Skip((paging.Page - 1) * paging.PageSize)
                    .Take(paging.PageSize)
                    .Select(i => new PropertyReadDto { Id = i, Name = $"Property {i}", AddressLine1 = "1 Main St", City = "City", State = "ST", Zip = "00000", Country = "US" })
                    .ToList();
                return new PagedResult<PropertyReadDto>
                {
                    Items = items,
                    Page = paging.Page,
                    PageSize = paging.PageSize,
                    Total = total
                };
            });

        using var output = new MemoryStream();
        Func<Task> act = () => CreateService()
            .ExportAsync("properties", new ExportQuery(), output, cts.Token);

        await act.Should().ThrowAsync<OperationCanceledException>();
        var content = Encoding.UTF8.GetString(output.ToArray());
        content.Should().Contain("Property 200");
        content.Should().NotContain("Property 201");
    }

    [Fact]
    public async Task ExportAsync_RunsWithinTransaction_AndCommitsOnSuccess()
    {
        var transaction = new Mock<IDbContextTransaction>();
        _uow.Setup(u => u.BeginTransactionAsync(It.IsAny<IsolationLevel>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(transaction.Object);
        SetupSingleProperty("Tx Property");

        await ExportTextAsync(CreateService(), "properties", new ExportQuery(), TestContext.Current.CancellationToken);

        _uow.Verify(u => u.BeginTransactionAsync(It.IsAny<IsolationLevel>(), It.IsAny<CancellationToken>()), Times.Once);
        transaction.Verify(t => t.CommitAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ExportAsync_DoesNotCommitTransaction_WhenExportFails()
    {
        var transaction = new Mock<IDbContextTransaction>();
        _uow.Setup(u => u.BeginTransactionAsync(It.IsAny<IsolationLevel>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(transaction.Object);
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
            .ThrowsAsync(new InvalidOperationException("loader failed"));

        Func<Task> act = () => ExportTextAsync(CreateService(), "properties", new ExportQuery());

        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("loader failed");
        transaction.Verify(t => t.CommitAsync(It.IsAny<CancellationToken>()), Times.Never);
        transaction.Verify(t => t.DisposeAsync(), Times.Once);
    }

    [Fact]
    public async Task ExportAsync_Completes_WhenPageTotalChangesMidStream()
    {
        // Regression: the row limit was re-checked against every page total,
        // so a concurrent change pushing the total over the limit threw after
        // streaming had started and produced a truncated response. The limit
        // is now checked once against the transaction snapshot before writing.
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
            .ReturnsAsync((PagedQuery paging, CancellationToken _, int? _) => paging.Page switch
            {
                1 => new PagedResult<PropertyReadDto>
                {
                    Items = Enumerable.Range(1, 200).Select(PropertyRow).ToList(),
                    Page = 1,
                    PageSize = paging.PageSize,
                    Total = 250
                },
                2 => new PagedResult<PropertyReadDto>
                {
                    Items = Enumerable.Range(201, 50).Select(PropertyRow).ToList(),
                    Page = 2,
                    PageSize = paging.PageSize,
                    Total = 999_999
                },
                _ => new PagedResult<PropertyReadDto>
                {
                    Items = [],
                    Page = paging.Page,
                    PageSize = paging.PageSize,
                    Total = 999_999
                }
            });

        var (_, content) = await ExportTextAsync(CreateService(), "properties", new ExportQuery(), TestContext.Current.CancellationToken);

        content.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Should().HaveCount(251);
    }

    [Fact]
    public async Task ExportAsync_Payments_StreamsWithinRealSqliteTransaction()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync(cancellationToken);
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync(cancellationToken);

        // Seed the FK chain Payment -> Lease -> Unit/Tenant -> Property.
        db.Properties.Add(new Property
        {
            Id = 1,
            Name = "P1",
            AddressLine1 = "1 Main St",
            City = "City",
            State = "ST",
            Zip = "00000",
            Country = "US"
        });
        db.Units.Add(new Unit { Id = 1, PropertyId = 1, UnitNumber = "1A" });
        db.Tenants.Add(new Tenant
        {
            Id = 1,
            FirstName = "Test",
            LastName = "Tenant",
            Email = "t@test.local"
        });
        db.Leases.Add(new Lease
        {
            Id = 1,
            UnitId = 1,
            TenantId = 1,
            StartDateUtc = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            EndDateUtc = new DateTime(2027, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            MonthlyRent = 1000m
        });

        var firstPaidOn = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        for (var i = 1; i <= 250; i++)
        {
            db.Payments.Add(new Payment
            {
                Id = i,
                LeaseId = 1,
                PaidOnUtc = firstPaidOn.AddDays(i),
                Amount = i,
                Reference = $"REF-{i}"
            });
        }
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();

        var service = CreateService(uow: new UnitOfWork(db));
        var (_, content) = await ExportTextAsync(service, "payments", new ExportQuery(), cancellationToken);

        content.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Should().HaveCount(251);
    }

    private static PropertyReadDto PropertyRow(int id) => new()
    {
        Id = id,
        Name = $"Property {id}",
        AddressLine1 = "1 Main St",
        City = "City",
        State = "ST",
        Zip = "00000",
        Country = "US"
    };

    private void SetupSingleProperty(string name)
    {
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
            .ReturnsAsync(new PagedResult<PropertyReadDto>
            {
                Items =
                [
                    new PropertyReadDto
                    {
                        Id = 1,
                        Name = name,
                        AddressLine1 = "1 Main St",
                        City = "City",
                        State = "ST",
                        Zip = "00000",
                        Country = "US"
                    }
                ],
                Total = 1
            });
    }

    private void SetupEntityWithTotal(string entity, int total)
    {
        switch (entity)
        {
            case "properties":
                _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
                    .ReturnsAsync(new PagedResult<PropertyReadDto> { Items = [new PropertyReadDto { Id = 1, Name = "P1", AddressLine1 = "A1", City = "C", State = "S", Zip = "Z", Country = "US" }], Total = total });
                break;
            case "tenants":
                _tenants.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
                    .ReturnsAsync(new PagedResult<TenantReadDto> { Items = [new TenantReadDto { Id = 1, FirstName = "F", LastName = "L", Email = "t@test.local" }], Total = total });
                break;
            case "units":
                _units.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<int?>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
                    .ReturnsAsync(new PagedResult<UnitReadDto> { Items = [new UnitReadDto { Id = 1, UnitNumber = "1A" }], Total = total });
                break;
            case "leases":
                _leases.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<int?>(), It.IsAny<int?>(), It.IsAny<bool?>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
                    .ReturnsAsync(new PagedResult<LeaseReadDto> { Items = [new LeaseReadDto { Id = 1 }], Total = total });
                break;
            case "maintenance":
                _maintenance.Setup(s => s.GetAsync(It.IsAny<PagedQuery>(), It.IsAny<int?>(), It.IsAny<int?>(), It.IsAny<int?>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
                    .ReturnsAsync(new PagedResult<MaintenanceReadDto> { Items = [new MaintenanceReadDto { Id = 1 }], Total = total });
                break;
            case "audit":
                _audit.Setup(s => s.GetPagedAsync(It.IsAny<PagedQuery>(), It.IsAny<string?>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
                    .ReturnsAsync(new PagedResult<AuditLogReadDto> { Items = [new AuditLogReadDto { Id = 1 }], Total = total });
                break;
            case "payments":
                _payments.Setup(s => s.GetForLeaseAsync(It.IsAny<PagedQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>(), It.IsAny<int?>()))
                    .ReturnsAsync(new PagedResult<PaymentReadDto> { Items = [new PaymentReadDto { Id = 1 }], Total = total });
                break;
        }
    }

    private static AppDbContext CreatePaymentsContext(int count)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"export_payments_{Guid.NewGuid():N}")
            .Options);
        var firstPaidOn = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        for (var i = 1; i <= count; i++)
        {
            db.Payments.Add(new Payment
            {
                Id = i,
                LeaseId = 1,
                PaidOnUtc = firstPaidOn.AddDays(i),
                Amount = i,
                Reference = $"REF-{i}"
            });
        }
        db.SaveChanges();
        db.ChangeTracker.Clear();
        return db;
    }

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

    private ExportService CreateService(int? maxRows = null, IUnitOfWork? uow = null)
    {
        IConfiguration configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(maxRows.HasValue
                ? new Dictionary<string, string?> { ["Exports:MaxRows"] = maxRows.Value.ToString() }
                : [])
            .Build();

        return new ExportService(
            uow ?? _uow.Object, _properties.Object, _tenants.Object, _units.Object, _leases.Object,
            _payments.Object, _maintenance.Object, _audit.Object, configuration);
    }
}
