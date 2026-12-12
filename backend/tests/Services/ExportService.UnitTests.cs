using System.Text;
using backend.Data;
using backend.Domain.Entities;
using backend.Dtos.Audit;
using backend.Dtos.Common;
using backend.Dtos.Exports;
using backend.Dtos.Leases;
using backend.Dtos.Maintenance;
using backend.Dtos.Payments;
using backend.Dtos.Properties;
using backend.Dtos.Tenants;
using backend.Dtos.Units;
using backend.Repositories.Ef;
using backend.Repositories.Interfaces;
using backend.Services.Implementations;
using backend.Services.Interfaces;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Moq;
using Xunit;

namespace backend.Tests.Services;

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
        var observedPaging = new List<(int Page, int PageSize)>();
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>()))
            .Callback<PagedQuery, CancellationToken>((paging, _) => observedPaging.Add((paging.Page, paging.PageSize)))
            .ReturnsAsync((PagedQuery paging, CancellationToken _) =>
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
        observedPaging.Should().Equal((1, 200), (2, 200));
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
        _units.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<int?>(), It.IsAny<CancellationToken>()))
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
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((PagedQuery paging, CancellationToken _) =>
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

    private void SetupSingleProperty(string name)
    {
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>()))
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
                _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>()))
                    .ReturnsAsync(new PagedResult<PropertyReadDto> { Items = [new PropertyReadDto { Id = 1, Name = "P1", AddressLine1 = "A1", City = "C", State = "S", Zip = "Z", Country = "US" }], Total = total });
                break;
            case "tenants":
                _tenants.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<CancellationToken>()))
                    .ReturnsAsync(new PagedResult<TenantReadDto> { Items = [new TenantReadDto { Id = 1, FirstName = "F", LastName = "L", Email = "t@test.local" }], Total = total });
                break;
            case "units":
                _units.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<int?>(), It.IsAny<CancellationToken>()))
                    .ReturnsAsync(new PagedResult<UnitReadDto> { Items = [new UnitReadDto { Id = 1, UnitNumber = "1A" }], Total = total });
                break;
            case "leases":
                _leases.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<int?>(), It.IsAny<int?>(), It.IsAny<bool?>(), It.IsAny<CancellationToken>()))
                    .ReturnsAsync(new PagedResult<LeaseReadDto> { Items = [new LeaseReadDto { Id = 1 }], Total = total });
                break;
            case "maintenance":
                _maintenance.Setup(s => s.GetAsync(It.IsAny<PagedQuery>(), It.IsAny<int?>(), It.IsAny<int?>(), It.IsAny<int?>(), It.IsAny<CancellationToken>()))
                    .ReturnsAsync(new PagedResult<MaintenanceReadDto> { Items = [new MaintenanceReadDto { Id = 1 }], Total = total });
                break;
            case "audit":
                _audit.Setup(s => s.GetPagedAsync(It.IsAny<PagedQuery>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()))
                    .ReturnsAsync(new PagedResult<AuditLogReadDto> { Items = [new AuditLogReadDto { Id = 1 }], Total = total });
                break;
            case "payments":
                _payments.Setup(s => s.GetForLeaseAsync(It.IsAny<PagedQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>()))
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

    private ExportService CreateService(int? maxRows = null)
    {
        IConfiguration configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(maxRows.HasValue
                ? new Dictionary<string, string?> { ["Exports:MaxRows"] = maxRows.Value.ToString() }
                : [])
            .Build();

        return new ExportService(
            _uow.Object, _properties.Object, _tenants.Object, _units.Object, _leases.Object,
            _payments.Object, _maintenance.Object, _audit.Object, configuration);
    }
}
