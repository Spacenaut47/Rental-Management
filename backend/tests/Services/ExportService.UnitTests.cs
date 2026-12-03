using backend.Dtos.Common;
using backend.Dtos.Exports;
using backend.Dtos.Properties;
using backend.Dtos.Units;
using backend.Repositories.Interfaces;
using backend.Services.Implementations;
using backend.Services.Interfaces;
using FluentAssertions;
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

        var result = await CreateService().ExportAsync(
            "properties",
            new ExportQuery { Page = 99, PageSize = 1 },
            CancellationToken.None);

        result.Content.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Should().HaveCount(total + 1);
        observedPaging.Should().Equal((1, 200), (2, 200));
    }

    [Fact]
    public async Task ExportAsync_ThrowsForUnsupportedEntity()
    {
        Func<Task> act = () => CreateService().ExportAsync("users", new ExportQuery());

        await act.Should().ThrowAsync<ArgumentException>();
    }

    [Theory]
    [InlineData("=SUM(A1)")]
    [InlineData("+1")]
    [InlineData("-1")]
    [InlineData("@cmd")]
    public async Task ExportAsync_NeutralizesSpreadsheetFormulaPrefixes(string name)
    {
        _properties.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>()))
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

        var result = await CreateService().ExportAsync(
            "properties",
            new ExportQuery(),
            CancellationToken.None);

        result.Content.Should().Contain($"'{name}");
    }

    [Fact]
    public async Task ExportAsync_DoesNotEscapeNegativeNumbers()
    {
        _units.Setup(s => s.GetAllAsync(It.IsAny<PagedQuery>(), It.IsAny<int?>()))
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

        var result = await CreateService().ExportAsync(
            "units",
            new ExportQuery(),
            CancellationToken.None);

        result.Content.Should().Contain(",-100.50,");
        result.Content.Should().NotContain("'-100.50");
    }

    private ExportService CreateService()
        => new(_uow.Object, _properties.Object, _tenants.Object, _units.Object, _leases.Object,
            _payments.Object, _maintenance.Object, _audit.Object);
}
