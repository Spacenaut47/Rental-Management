using System.Globalization;
using System.Text;
using RentalManagement.Domain.Entities;

namespace RentalManagement.Application.Common;

/// <summary>
/// Renders a lease agreement to a PDF document using only the PDF standard
/// fonts (Helvetica/Helvetica-Bold), so no font files, external services, or
/// third-party packages are required at generation time. Output is
/// deterministic for a given agreement snapshot and signature state.
/// </summary>
public static class LeaseAgreementPdfGenerator
{
    public const string TenantConsentTemplate =
        "By signing electronically, I confirm that I have read and agree to this agreement " +
        "(version {0}) and that this electronic signature represents my consent.";

    private const double PageWidth = 612;
    private const double PageHeight = 792;
    private const double Margin = 54;
    private const double Top = 738;
    private const double Bottom = 64;

    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;

    public static byte[] Generate(LeaseAgreement agreement)
    {
        ArgumentNullException.ThrowIfNull(agreement);

        var builder = new PageBuilder();
        RenderTitle(builder, agreement);
        RenderParties(builder, agreement);
        RenderProperty(builder, agreement);
        RenderLeaseTerms(builder, agreement);
        RenderSignatures(builder, agreement);

        var pages = builder.BuildPages();

        var streams = new List<byte[]>(pages.Count);
        for (var i = 0; i < pages.Count; i++)
        {
            var footer = FooterCommand(agreement, i + 1, pages.Count);
            streams.Add(ToWinAnsiBytes(pages[i] + footer));
        }

        return AssemblePdf(streams);
    }

    public static string ConsentTextFor(LeaseAgreement agreement)
        => string.Format(Invariant, TenantConsentTemplate, agreement.Version);

    /// <summary>
    /// The generator renders WinAnsi text only. Rather than silently replacing
    /// unsupported characters in names, addresses, or terms, generation fails
    /// explicitly so the caller can correct the value.
    /// </summary>
    public static void EnsureSupportedText(string? value, string fieldName)
    {
        if (string.IsNullOrEmpty(value))
            return;

        foreach (var ch in value)
        {
            if (!IsSupported(ch))
                throw new ArgumentException(
                    $"Field '{fieldName}' contains characters that cannot be represented in the generated PDF (U+{(int)ch:X4}).");
        }
    }

    private static bool IsSupported(char ch) =>
        ch is '\r' or '\n' or '\t' ||
        (ch >= '\u0020' && ch <= '\u007E') ||
        (ch >= '\u00A0' && ch <= '\u00FF') ||
        ch is '\u2013' or '\u2014' or '\u2018' or '\u2019' or '\u201C' or '\u201D'
            or '\u2022' or '\u2026' or '\u20AC' or '\u20B9' or '\u2192';

    private static void RenderTitle(PageBuilder builder, LeaseAgreement agreement)
    {
        builder.Text("RESIDENTIAL LEASE AGREEMENT", "F2", 18, centered: true);
        builder.Space(4);
        builder.Text(agreement.PropertyName, "F1", 12, centered: true, gray: 0.35);
        builder.Space(14);
        builder.Rule();
        builder.Space(14);
        builder.Text(
            $"Agreement #{agreement.Id}  |  Version {agreement.Version}  |  Status: {agreement.Status}",
            "F1",
            10,
            centered: true,
            gray: 0.45);
        builder.Space(10);
    }

    private static void RenderParties(PageBuilder builder, LeaseAgreement agreement)
    {
        builder.Heading("1. Parties");
        builder.Field("Landlord / Manager:", "The property manager for the property below");
        builder.Field("Tenant:", agreement.TenantName);
        builder.Field("Tenant email:", agreement.TenantEmail);
        builder.Space(6);
    }

    private static void RenderProperty(PageBuilder builder, LeaseAgreement agreement)
    {
        builder.Heading("2. Property");
        builder.Field("Property:", agreement.PropertyName);
        builder.Field("Address:", FormatAddress(agreement));
        builder.Field("Unit:", agreement.UnitNumber);
        builder.Space(6);
    }

    private static void RenderLeaseTerms(PageBuilder builder, LeaseAgreement agreement)
    {
        builder.Heading("3. Lease terms");
        builder.Field("Lease start:", FormatDate(agreement.StartDateUtc));
        builder.Field("Lease end:", FormatDate(agreement.EndDateUtc));
        builder.Field("Monthly rent:", FormatMoney(agreement.MonthlyRent));
        builder.Field("Security deposit:", FormatMoney(agreement.SecurityDeposit));
        builder.Field("Rent due day:", $"{Ordinal(agreement.PaymentDueDay)} of each month");
        builder.Space(8);

        foreach (var paragraph in agreement.TermsText.Split(["\r\n\r\n", "\n\n"], StringSplitOptions.None))
        {
            builder.Paragraph(paragraph.Trim());
            builder.Space(4);
        }
    }

    private static void RenderSignatures(PageBuilder builder, LeaseAgreement agreement)
    {
        builder.Heading("4. Signatures");

        builder.Text("Manager signature", "F2", 10.5);
        builder.Space(26);
        builder.Rule();
        builder.Space(6);
        if (agreement.ManagerSignerName is not null && agreement.ManagerSignedAtUtc is { } managerAt)
        {
            builder.Paragraph($"Signed by: {agreement.ManagerSignerName}", fontSize: 10);
            builder.Text($"Date: {FormatDateTime(managerAt)} UTC", "F1", 10, gray: 0.35);
        }
        else
        {
            builder.Text("Pending manager signature", "F1", 10, gray: 0.45);
        }

        builder.Space(16);
        builder.Text("Tenant signature", "F2", 10.5);
        builder.Space(26);
        builder.Rule();
        builder.Space(6);
        if (agreement.TenantSignerName is not null && agreement.TenantSignedAtUtc is { } tenantAt)
        {
            builder.Paragraph($"Signed by: {agreement.TenantSignerName}", fontSize: 10);
            builder.Text($"Date: {FormatDateTime(tenantAt)} UTC", "F1", 10, gray: 0.35);
            if (!string.IsNullOrWhiteSpace(agreement.TenantConsentText))
            {
                builder.Space(6);
                builder.Paragraph(agreement.TenantConsentText, fontSize: 9, gray: 0.35);
            }
        }
        else
        {
            builder.Text("Pending tenant signature", "F1", 10, gray: 0.45);
        }

        builder.Space(12);
        builder.Paragraph(
            "This document was generated electronically from the recorded lease terms. " +
            "It is provided for operational use and does not by itself constitute legal advice.",
            fontSize: 9,
            gray: 0.45);
    }

    private static string FooterCommand(LeaseAgreement agreement, int page, int totalPages)
    {
        var text = $"Agreement #{agreement.Id} - Version {agreement.Version} - Page {page} of {totalPages}";
        return TextCommand(text, "F1", 8, Margin, 40, gray: 0.5);
    }

    private static string FormatAddress(LeaseAgreement agreement)
    {
        var line = string.IsNullOrWhiteSpace(agreement.PropertyAddressLine2)
            ? agreement.PropertyAddressLine1
            : $"{agreement.PropertyAddressLine1}, {agreement.PropertyAddressLine2}";
        return $"{line}, {agreement.City}, {agreement.State} {agreement.Zip}, {agreement.Country}";
    }

    private static string FormatDate(DateTime value)
        => value.ToString("yyyy-MM-dd", Invariant);

    private static string FormatDateTime(DateTime value)
        => value.ToString("yyyy-MM-dd HH:mm", Invariant);

    private static string FormatMoney(decimal value)
        => "$" + value.ToString("#,##0.00", Invariant);

    private static string Ordinal(int day) => day switch
    {
        1 or 21 or 31 => $"{day}st",
        2 or 22 => $"{day}nd",
        3 or 23 => $"{day}rd",
        _ => $"{day}th"
    };

    private static string TextCommand(string text, string font, double size, double x, double y, double gray)
        => $"BT /{font} {Num(size)} Tf {Num(gray)} g 1 0 0 1 {Num(x)} {Num(y)} Tm ({Escape(text)}) Tj ET\n";

    private static string Num(double value)
        => value.ToString("0.##", Invariant);

    private static string Escape(string text)
    {
        var result = new StringBuilder(text.Length);
        foreach (var ch in text)
        {
            switch (ch)
            {
                case '\\': result.Append("\\\\"); break;
                case '(': result.Append("\\("); break;
                case ')': result.Append("\\)"); break;
                case '\t': result.Append(' '); break;
                case '\r' or '\n': break;
                case >= '\u0080' and <= '\u00FF':
                    result.Append('\\').Append(Convert.ToString(ch, 8).PadLeft(3, '0'));
                    break;
                case '\u2013' or '\u2014' or '\u2018' or '\u2019' or '\u201C' or '\u201D'
                    or '\u2022' or '\u2026' or '\u20AC':
                    // Mapped to WinAnsi bytes in ToWinAnsiBytes.
                    result.Append(ch);
                    break;
                case '\u20B9':
                    result.Append("Rs.");
                    break;
                case '\u2192':
                    result.Append("->");
                    break;
                default:
                    result.Append(ch <= '\u007F' ? ch : '?');
                    break;
            }
        }
        return result.ToString();
    }

    private static byte[] ToWinAnsiBytes(string text)
    {
        var bytes = new byte[text.Length];
        for (var i = 0; i < text.Length; i++)
        {
            var ch = text[i];
            bytes[i] = ch switch
            {
                '\u2013' => 0x96, // en dash
                '\u2014' => 0x97, // em dash
                '\u2018' => 0x91,
                '\u2019' => 0x92,
                '\u201C' => 0x93,
                '\u201D' => 0x94,
                '\u2022' => 0x95, // bullet
                '\u2026' => 0x85, // ellipsis
                '\u20AC' => 0x80, // euro
                _ => ch <= '\u00FF' ? (byte)ch : (byte)'?'
            };
        }
        return bytes;
    }

    private static byte[] AssemblePdf(IReadOnlyList<byte[]> streams)
    {
        using var output = new MemoryStream();
        var offsets = new List<long>();

        void WriteAscii(string text)
        {
            var bytes = Encoding.ASCII.GetBytes(text);
            output.Write(bytes, 0, bytes.Length);
        }

        void BeginObject(int number)
        {
            offsets.Add(output.Position);
            WriteAscii($"{number} 0 obj\n");
        }

        WriteAscii("%PDF-1.4\n");
        // Binary marker comment so transfer tools treat the file as binary.
        output.Write([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A], 0, 6);

        BeginObject(1);
        WriteAscii("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

        BeginObject(2);
        var kids = string.Join(" ", streams.Select((_, i) => $"{5 + i * 2} 0 R"));
        WriteAscii($"<< /Type /Pages /Kids [{kids}] /Count {streams.Count} >>\nendobj\n");

        BeginObject(3);
        WriteAscii("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");

        BeginObject(4);
        WriteAscii("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n");

        for (var i = 0; i < streams.Count; i++)
        {
            var pageObject = 5 + i * 2;
            var contentObject = pageObject + 1;

            BeginObject(pageObject);
            WriteAscii(
                "<< /Type /Page /Parent 2 0 R " +
                $"/MediaBox [0 0 {Num(PageWidth)} {Num(PageHeight)}] " +
                $"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {contentObject} 0 R >>\nendobj\n");

            BeginObject(contentObject);
            WriteAscii($"<< /Length {streams[i].Length} >>\nstream\n");
            output.Write(streams[i], 0, streams[i].Length);
            WriteAscii("\nendstream\nendobj\n");
        }

        var xrefPosition = output.Position;
        var objectCount = 4 + streams.Count * 2;
        WriteAscii($"xref\n0 {objectCount + 1}\n");
        WriteAscii("0000000000 65535 f \n");
        foreach (var offset in offsets)
            WriteAscii($"{offset:D10} 00000 n \n");
        WriteAscii($"trailer\n<< /Size {objectCount + 1} /Root 1 0 R >>\nstartxref\n{xrefPosition}\n%%EOF\n");

        return output.ToArray();
    }

    private sealed class PageBuilder
    {
        private readonly List<string> _pages = [];
        private readonly StringBuilder _current = new();
        private double _y = Top;

        public void Text(string text, string font, double size, bool centered = false, double gray = 0)
        {
            EnsureSpace(size + 4);
            var x = centered
                ? Math.Max(Margin, (PageWidth - EstimateWidth(text, size)) / 2)
                : Margin;
            _current.Append(TextCommand(text, font, size, x, _y, gray));
            _y -= size + 5;
        }

        public void Heading(string text)
        {
            EnsureSpace(30);
            _y -= 6;
            _current.Append(TextCommand(text, "F2", 11.5, Margin, _y, 0.15));
            _y -= 6;
            Rule();
            _y -= 16;
        }

        public void Field(string label, string value)
        {
            const double labelWidth = 150;
            var lines = Wrap(value, MaxChars(10, PageWidth - Margin * 2 - labelWidth));
            EnsureSpace(15 + (lines.Count - 1) * 14);
            _current.Append(TextCommand(label, "F2", 10, Margin, _y, 0.15));
            for (var i = 0; i < lines.Count; i++)
            {
                _current.Append(TextCommand(lines[i], "F1", 10, Margin + labelWidth, _y, 0));
                _y -= 14;
            }
            _y -= 1;
        }

        public void Paragraph(string text, double fontSize = 10, double gray = 0)
        {
            foreach (var line in Wrap(text, MaxChars(fontSize, PageWidth - Margin * 2)))
            {
                EnsureSpace(fontSize + 4);
                _current.Append(TextCommand(line, "F1", fontSize, Margin, _y, gray));
                _y -= fontSize + 4;
            }
        }

        public void Rule()
        {
            EnsureSpace(6);
            _current.Append($"0.75 G {Num(Margin)} {Num(_y)} m {Num(PageWidth - Margin)} {Num(_y)} l S\n");
        }

        public void Space(double points)
        {
            _y -= points;
            if (_y < Bottom)
                NewPage();
        }

        public List<string> BuildPages()
        {
            _pages.Add(_current.ToString());
            return _pages;
        }

        private void EnsureSpace(double needed)
        {
            if (_y - needed < Bottom)
                NewPage();
        }

        private void NewPage()
        {
            _pages.Add(_current.ToString());
            _current.Clear();
            _y = Top;
        }

        private static int MaxChars(double fontSize, double widthPoints)
            => Math.Max(10, (int)(widthPoints / (fontSize * 0.52)));

        private static double EstimateWidth(string text, double fontSize)
            => text.Length * fontSize * 0.58;

        private static List<string> Wrap(string text, int maxChars)
        {
            var lines = new List<string>();
            foreach (var segment in text.Replace("\r\n", "\n").Split('\n'))
            {
                if (string.IsNullOrWhiteSpace(segment))
                {
                    lines.Add(string.Empty);
                    continue;
                }

                var current = string.Empty;
                foreach (var word in segment.Split(' ', StringSplitOptions.RemoveEmptyEntries))
                {
                    var candidate = current.Length == 0 ? word : $"{current} {word}";
                    if (candidate.Length <= maxChars)
                    {
                        current = candidate;
                        continue;
                    }

                    if (current.Length > 0)
                        lines.Add(current);
                    current = word.Length <= maxChars
                        ? word
                        : HardSplit(word, maxChars, lines);
                }

                if (current.Length > 0)
                    lines.Add(current);
            }

            return lines.Count == 0 ? [string.Empty] : lines;
        }

        private static string HardSplit(string word, int maxChars, List<string> lines)
        {
            while (word.Length > maxChars)
            {
                lines.Add(word[..maxChars]);
                word = word[maxChars..];
            }
            return word;
        }
    }
}
