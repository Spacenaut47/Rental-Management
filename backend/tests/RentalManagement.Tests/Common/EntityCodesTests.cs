using FluentAssertions;
using RentalManagement.Application.Common;
using RentalManagement.Application.Dtos.Documents;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Application.Dtos.Tenants;
using RentalManagement.Application.Dtos.Units;
using Xunit;

namespace RentalManagement.Tests.Common;

public class EntityCodesTests
{
    [Fact]
    public void EntityCodes_FormatIdsDeterministically()
    {
        EntityCodes.Property(12).Should().Be("PROP-012");
        EntityCodes.Unit(130).Should().Be("UNT-130");
        EntityCodes.Tenant(5).Should().Be("TEN-005");
        EntityCodes.Lease(2041).Should().Be("LSE-2041");
        EntityCodes.Payment(1094).Should().Be("PAY-1094");
        EntityCodes.Maintenance(89).Should().Be("MNT-089");
        EntityCodes.Document(7).Should().Be("DOC-007");
    }

    [Fact]
    public void ReadDtos_ExposeComputedCodes()
    {
        new PropertyReadDto
        {
            Id = 12,
            Name = "Alpha",
            AddressLine1 = "1 Main",
            City = "Springfield",
            State = "IL",
            Zip = "62701",
            Country = "USA"
        }.Code.Should().Be("PROP-012");

        new UnitReadDto { Id = 130, PropertyId = 12, UnitNumber = "1A" }.Code.Should().Be("UNT-130");
        new TenantReadDto { Id = 5, FirstName = "Ada", LastName = "Lovelace", Email = "ada@test.local" }.Code.Should().Be("TEN-005");
        new LeaseReadDto { Id = 2041, UnitId = 130, TenantId = 5 }.Code.Should().Be("LSE-2041");

        var payment = new PaymentReadDto { Id = 1094, LeaseId = 2041 };
        payment.Code.Should().Be("PAY-1094");
        payment.LeaseCode.Should().Be("LSE-2041");

        new MaintenanceReadDto { Id = 89, PropertyId = 12 }.Code.Should().Be("MNT-089");

        var doc = new LeaseAgreementReadDto { Id = 7, LeaseId = 2041 };
        doc.Code.Should().Be("DOC-007");
        doc.LeaseCode.Should().Be("LSE-2041");
    }
}
