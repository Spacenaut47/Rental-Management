using System.Globalization;
using System.Text;
using backend.Domain.Entities;
using backend.Dtos.Common;
using backend.Dtos.Exports;
using backend.Dtos.Payments;
using backend.Repositories.Interfaces;
using backend.Services.Common;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace backend.Services.Implementations;

public class ExportService : IExportService
{
    private const int PageSize = 200;
    private const int DefaultMaxExportRows = 10_000;

    private static readonly string[] PropertyHeaders =
        ["Id", "Name", "Description", "AddressLine1", "AddressLine2", "City", "State", "Zip", "Country", "CreatedAt", "UpdatedAt"];
    private static readonly string[] TenantHeaders =
        ["Id", "FirstName", "LastName", "Email", "Phone", "CreatedAt", "UpdatedAt"];
    private static readonly string[] UnitHeaders =
        ["Id", "PropertyId", "UnitNumber", "Bedrooms", "Bathrooms", "Rent", "SizeSqFt", "IsOccupied"];
    private static readonly string[] LeaseHeaders =
        ["Id", "UnitId", "TenantId", "StartDateUtc", "EndDateUtc", "MonthlyRent", "SecurityDeposit", "IsActive", "CreatedAtUtc", "UpdatedAtUtc"];
    private static readonly string[] PaymentHeaders =
        ["Id", "LeaseId", "PaidOnUtc", "Amount", "Method", "Reference", "Notes"];
    private static readonly string[] MaintenanceHeaders =
        ["Id", "PropertyId", "UnitId", "TenantId", "Title", "Description", "Priority", "Status", "CreatedAtUtc", "UpdatedAtUtc"];
    private static readonly string[] AuditHeaders =
        ["Id", "Actor", "Action", "EntityName", "EntityId", "Details", "AtUtc"];

    private readonly IUnitOfWork _uow;
    private readonly IPropertyService _properties;
    private readonly ITenantService _tenants;
    private readonly IUnitService _units;
    private readonly ILeaseService _leases;
    private readonly IPaymentService _payments;
    private readonly IMaintenanceService _maintenance;
    private readonly IAuditLogService _audit;
    private readonly int _maxExportRows;

    public ExportService(
        IUnitOfWork uow,
        IPropertyService properties,
        ITenantService tenants,
        IUnitService units,
        ILeaseService leases,
        IPaymentService payments,
        IMaintenanceService maintenance,
        IAuditLogService audit,
        IConfiguration configuration)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _properties = properties ?? throw new ArgumentNullException(nameof(properties));
        _tenants = tenants ?? throw new ArgumentNullException(nameof(tenants));
        _units = units ?? throw new ArgumentNullException(nameof(units));
        _leases = leases ?? throw new ArgumentNullException(nameof(leases));
        _payments = payments ?? throw new ArgumentNullException(nameof(payments));
        _maintenance = maintenance ?? throw new ArgumentNullException(nameof(maintenance));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));

        var configuredMaxRows = configuration.GetValue("Exports:MaxRows", DefaultMaxExportRows);
        _maxExportRows = configuredMaxRows > 0 ? configuredMaxRows : DefaultMaxExportRows;
    }

    public async Task<string> ExportAsync(
        string entity,
        ExportQuery query,
        Stream output,
        CancellationToken cancellationToken = default)
    {
        var entityKey = ExportEntities.Normalize(entity);
        query ??= new ExportQuery();
        ArgumentNullException.ThrowIfNull(output);

        var fileName = $"{entityKey}-{DateTime.UtcNow.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}.csv";

        // Run the whole export in a single transaction so every page reads the
        // same database snapshot. Without it, concurrent inserts/deletes
        // between page requests could change the row count mid-stream (after
        // the response has started, when a limit error can no longer be
        // returned cleanly) and offset pagination could skip or duplicate rows.
        await using var transaction = await _uow.BeginTransactionAsync(cancellationToken: cancellationToken);

        // Rows are written one page at a time so neither the full result set
        // nor the complete CSV document is ever held in memory.
        await using var writer = new StreamWriter(output, new UTF8Encoding(false), leaveOpen: true);

        switch (entityKey)
        {
            case "properties":
                await WritePagedAsync(
                    PropertyHeaders,
                    (paging, token, knownTotal) => _properties.GetAllAsync(paging, token, knownTotal),
                    p => new object?[]
                    {
                        p.Id, p.Name, p.Description, p.AddressLine1, p.AddressLine2, p.City, p.State, p.Zip,
                        p.Country, p.CreatedAt, p.UpdatedAt
                    },
                    query,
                    writer,
                    cancellationToken);
                break;
            case "tenants":
                await WritePagedAsync(
                    TenantHeaders,
                    (paging, token, knownTotal) => _tenants.GetAllAsync(paging, token, knownTotal),
                    t => new object?[]
                    {
                        t.Id, t.FirstName, t.LastName, t.Email, t.Phone, t.CreatedAt, t.UpdatedAt
                    },
                    query,
                    writer,
                    cancellationToken);
                break;
            case "units":
                await WritePagedAsync(
                    UnitHeaders,
                    (paging, token, knownTotal) => _units.GetAllAsync(paging, query.PropertyId, token, knownTotal),
                    u => new object?[]
                    {
                        u.Id, u.PropertyId, u.UnitNumber, u.Bedrooms, u.Bathrooms, u.Rent, u.SizeSqFt, u.IsOccupied
                    },
                    query,
                    writer,
                    cancellationToken);
                break;
            case "leases":
                await WritePagedAsync(
                    LeaseHeaders,
                    (paging, token, knownTotal) => _leases.GetAllAsync(
                        paging,
                        query.UnitId,
                        query.TenantId,
                        query.Active,
                        token,
                        knownTotal),
                    l => new object?[]
                    {
                        l.Id, l.UnitId, l.TenantId, l.StartDateUtc, l.EndDateUtc, l.MonthlyRent, l.SecurityDeposit,
                        l.IsActive, l.CreatedAtUtc, l.UpdatedAtUtc
                    },
                    query,
                    writer,
                    cancellationToken);
                break;
            case "payments":
                await WritePagedAsync(
                    PaymentHeaders,
                    (paging, token, knownTotal) => GetPaymentsPageAsync(paging, query, token, knownTotal),
                    p => new object?[]
                    {
                        p.Id, p.LeaseId, p.PaidOnUtc, p.Amount, p.Method, p.Reference, p.Notes
                    },
                    query,
                    writer,
                    cancellationToken);
                break;
            case "maintenance":
                await WritePagedAsync(
                    MaintenanceHeaders,
                    (paging, token, knownTotal) => _maintenance.GetAsync(
                        paging,
                        query.PropertyId,
                        query.UnitId,
                        query.TenantId,
                        token,
                        knownTotal),
                    m => new object?[]
                    {
                        m.Id, m.PropertyId, m.UnitId, m.TenantId, m.Title, m.Description, m.Priority, m.Status,
                        m.CreatedAtUtc, m.UpdatedAtUtc
                    },
                    query,
                    writer,
                    cancellationToken);
                break;
            case "audit":
                await WritePagedAsync(
                    AuditHeaders,
                    (paging, token, knownTotal) => _audit.GetPagedAsync(paging, query.Entity, token, knownTotal),
                    a => new object?[]
                    {
                        a.Id, a.Actor, a.Action, a.EntityName, a.EntityId, a.Details, a.AtUtc
                    },
                    query,
                    writer,
                    cancellationToken);
                break;
            default:
                throw new ArgumentException($"Unsupported export entity '{entity}'.", nameof(entity));
        }

        await writer.FlushAsync(cancellationToken);

        if (transaction is not null)
            await transaction.CommitAsync(cancellationToken);

        return fileName;
    }

    private async Task WritePagedAsync<TDto>(
        string[] headers,
        Func<PagedQuery, CancellationToken, int?, Task<PagedResult<TDto>>> loader,
        Func<TDto, object?[]> mapRow,
        ExportQuery query,
        StreamWriter writer,
        CancellationToken cancellationToken)
    {
        var paging = new PagedQuery
        {
            Search = query.Search,
            SortBy = query.SortBy,
            SortDir = query.SortDir,
            Page = 1,
            PageSize = PageSize
        };

        cancellationToken.ThrowIfCancellationRequested();
        var page = await loader(paging, cancellationToken, null);

        // The row limit is checked once, before anything is written. The
        // surrounding transaction snapshot keeps the total consistent across
        // pages, and that captured total is passed back to every subsequent
        // loader call so the underlying services count exactly once instead
        // of re-counting per page; termination uses the same captured value.
        EnsureWithinRowLimit(page.Total);
        var snapshotTotal = page.Total;

        await WriteRowAsync(headers, writer, cancellationToken);

        var rowsWritten = 0;
        while (true)
        {
            foreach (var item in page.Items)
            {
                cancellationToken.ThrowIfCancellationRequested();
                await WriteRowAsync(mapRow(item), writer, cancellationToken);
                rowsWritten++;
            }

            if (page.Items.Count == 0 || rowsWritten >= snapshotTotal) break;

            cancellationToken.ThrowIfCancellationRequested();
            paging.Page++;
            page = await loader(paging, cancellationToken, snapshotTotal);
        }
    }

    private void EnsureWithinRowLimit(int totalRows)
    {
        if (totalRows > _maxExportRows)
            throw new InvalidOperationException(
                $"Export exceeds the maximum permitted row count of {_maxExportRows}. Refine the filters and try again.");
    }

    private static async Task WriteRowAsync(
        IEnumerable<object?> values,
        TextWriter writer,
        CancellationToken cancellationToken)
    {
        await writer.WriteAsync(string.Join(",", values.Select(Escape)).AsMemory(), cancellationToken);
        await writer.WriteAsync("\r\n".AsMemory(), cancellationToken);
    }

    private async Task<PagedResult<PaymentReadDto>> GetPaymentsPageAsync(
        PagedQuery paging,
        ExportQuery query,
        CancellationToken cancellationToken,
        int? knownTotal)
    {
        if (query.LeaseId.HasValue)
            return await _payments.GetForLeaseAsync(paging, query.LeaseId.Value, cancellationToken, knownTotal);

        paging.Normalize();

        if (paging.SortBy is not (null or "amount" or "paidOnUtc" or "id"))
            throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.", nameof(query));

        var payments = _uow.GetRepository<Payment>().Query().AsNoTracking();
        if (paging.Search is not null)
        {
            var search = paging.Search;
            payments = payments.Where(p =>
                p.Reference != null && p.Reference.Contains(search) ||
                p.Notes != null && p.Notes.Contains(search));
        }

        var descending = paging.SortDir != "asc";
        var sorted = paging.SortBy switch
        {
            "amount" => descending
                ? payments.OrderByDescending(p => p.Amount).ThenByDescending(p => p.Id)
                : payments.OrderBy(p => p.Amount).ThenBy(p => p.Id),
            "id" => descending ? payments.OrderByDescending(p => p.Id) : payments.OrderBy(p => p.Id),
            _ => descending
                ? payments.OrderByDescending(p => p.PaidOnUtc).ThenByDescending(p => p.Id)
                : payments.OrderBy(p => p.PaidOnUtc).ThenBy(p => p.Id)
        };

        // Count once: the caller passes the first page's total back as
        // knownTotal on subsequent pages (valid under the export's
        // transaction snapshot), avoiding a recount per page — notably
        // expensive for leading-wildcard searches, where each count scans.
        var total = knownTotal ?? await sorted.CountAsync(cancellationToken);
        var items = await sorted
            .Skip((paging.Page - 1) * paging.PageSize)
            .Take(paging.PageSize)
            .Select(p => new PaymentReadDto
            {
                Id = p.Id,
                LeaseId = p.LeaseId,
                PaidOnUtc = p.PaidOnUtc,
                Amount = p.Amount,
                Method = p.Method,
                Reference = p.Reference,
                Notes = p.Notes
            })
            .ToListAsync(cancellationToken);

        return new PagedResult<PaymentReadDto>
        {
            Items = items,
            Page = paging.Page,
            PageSize = paging.PageSize,
            Total = total
        };
    }

    private static string Escape(object? value)
    {
        var text = Format(value);
        if (value is string && IsFormulaRisk(text))
            text = "'" + text;
        return text.IndexOfAny([',', '"', '\r', '\n']) >= 0
            ? "\"" + text.Replace("\"", "\"\"") + "\""
            : text;
    }

    /// <summary>
    /// Spreadsheet applications skip leading whitespace and control characters
    /// before evaluating a cell, so a formula marker only needs to be the first
    /// significant character. Tabs and line breaks at the start are likewise
    /// stripped by some parsers, so they are treated as risky on their own.
    /// Full-width Unicode variants of the ASCII markers (＝ ＋ － ＠) are
    /// included because some locales interpret them as formulas too.
    /// </summary>
    private static bool IsFormulaRisk(string text)
    {
        var index = 0;
        while (index < text.Length && (char.IsWhiteSpace(text[index]) || char.IsControl(text[index])))
            index++;

        return index < text.Length && "=+-@\uFF1D\uFF0B\uFF0D\uFF20\t\r\n".Contains(text[index]);
    }

    private static string Format(object? value) => value switch
    {
        null => string.Empty,
        DateTime date => date.ToString("yyyy-MM-ddTHH:mm:ss.fff", CultureInfo.InvariantCulture),
        decimal number => number.ToString(CultureInfo.InvariantCulture),
        double number => number.ToString(CultureInfo.InvariantCulture),
        float number => number.ToString(CultureInfo.InvariantCulture),
        bool flag => flag ? "true" : "false",
        Enum enumValue => enumValue.ToString(),
        _ => Convert.ToString(value, CultureInfo.InvariantCulture) ?? string.Empty
    };
}
