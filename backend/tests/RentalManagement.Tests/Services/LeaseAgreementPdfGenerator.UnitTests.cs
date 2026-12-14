using System.Text;
using RentalManagement.Domain.Entities;
using RentalManagement.Application.Common;
using FluentAssertions;
using Xunit;

namespace RentalManagement.Tests.Services;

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
    public void Generate_WithLongTerms_PaginatesWithoutBlankTrailingPage()
    {
        var agreement = Sample();
        var paragraphs = Enumerable.Range(0, 60)
            .Select(i => $"Clause {i}: the tenant shall keep the unit in good repair and condition at all times.")
            .ToList();
        paragraphs.Add("CLAUSE-END marker text.");
        agreement.TermsText = string.Join("\n\n", paragraphs);

        var text = Encoding.ASCII.GetString(LeaseAgreementPdfGenerator.Generate(agreement));

        text.Should().Contain("CLAUSE-END marker text.");
        var footers = System.Text.RegularExpressions.Regex
            .Matches(text, @"Page (\d+) of (\d+)");
        footers.Count.Should().BeGreaterThan(1);
        var last = footers[^1];
        // The final page carries content (the end marker appears after the
        // second-to-last footer), so there is no blank trailing page.
        text.LastIndexOf("CLAUSE-END", StringComparison.Ordinal)
            .Should().BeGreaterThan(text.LastIndexOf($"Page {int.Parse(last.Groups[2].Value) - 1} of"));
    }

    [Fact]
    public void Generate_TransliteratesRupeeSign_AndRejectsUnsupportedCharacters()
    {
        var agreement = Sample();
        agreement.TermsText = "Rent is payable in \u20B9 1250 per month.";

        var text = Encoding.ASCII.GetString(LeaseAgreementPdfGenerator.Generate(agreement));
        text.Should().Contain("Rs. 1250");

        var act = () => LeaseAgreementPdfGenerator.EnsureSupportedText(
            "Tenant \u6d4b\u8bd5", "Tenant name");
        act.Should().Throw<ArgumentException>().WithMessage("*Tenant name*");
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
        agreement.Status = RentalManagement.Domain.Enums.LeaseAgreementStatus.Signed;

        var text = Encoding.ASCII.GetString(LeaseAgreementPdfGenerator.Generate(agreement));

        text.Should().Contain("Signed by: Pat Manager");
        text.Should().Contain("Signed by: Tom Tester");
        text.Should().Contain("version 2");
    }

    [Fact]
    public void Generate_SupportsEuro_RejectsControlChars_AndWrapsLongSignerNames()
    {
        var rejectAsciiControl = () => LeaseAgreementPdfGenerator.EnsureSupportedText("Bad\u0007Name", "Tenant name");
        rejectAsciiControl.Should().Throw<ArgumentException>().WithMessage("*Tenant name*");

        var rejectC1Control = () => LeaseAgreementPdfGenerator.EnsureSupportedText("Bad\u0085Name", "Tenant name");
        rejectC1Control.Should().Throw<ArgumentException>().WithMessage("*Tenant name*");

        var agreement = Sample();
        agreement.TermsText = "Deposit: \u20AC 500 per term.";
        agreement.ManagerSignerName = "Pat " + new string('M', 90);
        agreement.ManagerSignedAtUtc = new DateTime(2026, 1, 2, 10, 30, 0, DateTimeKind.Utc);

        LeaseAgreementPdfGenerator.EnsureSupportedText(agreement.TermsText, "Terms");
        var bytes = LeaseAgreementPdfGenerator.Generate(agreement);
        bytes.Should().Contain((byte)0x80);
        var text = Encoding.ASCII.GetString(bytes);
        text.Should().Contain("5th of each month");
        text.Should().NotContain("Day 5th of each month");
    }
}
