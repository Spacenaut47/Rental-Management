using System.Text;
using backend.Domain.Entities;
using backend.Services.Common;
using FluentAssertions;
using Xunit;

namespace backend.Tests.Services;

public class LeaseAgreementPdfGeneratorUnitTests
{
    private static LeaseAgreement Sample() => new()
    {
        Id = 42,
        LeaseId = 7,
        TenantId = 3,
        PropertyId = 2,
        UnitId = 9,
        Version = 2,
        PropertyName = "Oak (Prime) \\ Residence",
        PropertyAddressLine1 = "1 Main St",
        City = "Springfield",
        State = "IL",
        Zip = "62701",
        Country = "USA",
        UnitNumber = "4B",
        TenantName = "Tom (Jr) Tester",
        TenantEmail = "tom@test.local",
        StartDateUtc = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
        EndDateUtc = new DateTime(2027, 1, 1, 0, 0, 0, DateTimeKind.Utc),
        MonthlyRent = 1250m,
        SecurityDeposit = 625m,
        PaymentDueDay = 5,
        TermsText = "First paragraph of terms.\n\nSecond paragraph (with parens).",
        ContentSha256 = string.Empty,
        CreatedBy = "admin"
    };

    [Fact]
    public void Generate_ProducesPdfWithEscapedTextAndSignatureBlocks()
    {
        var bytes = LeaseAgreementPdfGenerator.Generate(Sample());
        var text = Encoding.ASCII.GetString(bytes);

        text.Should().StartWith("%PDF-1.4");
        text.Should().Contain("RESIDENTIAL LEASE AGREEMENT");
        text.Should().Contain(@"Oak \(Prime\) \\ Residence");
        text.Should().Contain(@"Tom \(Jr\) Tester");
        text.Should().Contain("$1,250.00");
        text.Should().Contain("Pending manager signature");
        text.Should().Contain("Pending tenant signature");
        text.Should().Contain("Page 1 of");
        text.TrimEnd().Should().EndWith("%%EOF");
    }

    [Fact]
    public void Generate_WithSignatures_RendersBothAndConsent()
    {
        var agreement = Sample();
        agreement.ManagerSignerName = "Pat Manager";
        agreement.ManagerSignedAtUtc = new DateTime(2026, 1, 2, 10, 30, 0, DateTimeKind.Utc);
        agreement.TenantSignerName = "Tom Tester";
        agreement.TenantSignedAtUtc = new DateTime(2026, 1, 3, 11, 0, 0, DateTimeKind.Utc);
        agreement.TenantConsentText = LeaseAgreementPdfGenerator.ConsentTextFor(agreement);
        agreement.Status = backend.Domain.Enums.LeaseAgreementStatus.Signed;

        var text = Encoding.ASCII.GetString(LeaseAgreementPdfGenerator.Generate(agreement));

        text.Should().Contain("Signed by: Pat Manager");
        text.Should().Contain("Signed by: Tom Tester");
        text.Should().Contain("version 2");
    }
}
