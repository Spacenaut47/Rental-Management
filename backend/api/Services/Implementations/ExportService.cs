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

    public ExportService(
        IUnitOfWork uow,
        IPropertyService properties,
        ITenantService tenants,
        IUnitService units,
        ILeaseService leases,
        IPaymentService payments,
        IMaintenanceService maintenance,
        IAuditLogService audit)
    {
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _properties = properties ?? throw new ArgumentNullException(nameof(properties));
        _tenants = tenants ?? throw new ArgumentNullException(nameof(tenants));
        _units = units ?? throw new ArgumentNullException(nameof(units));
        _leases = leases ?? throw new ArgumentNullException(nameof(leases));
        _payments = payments ?? throw new ArgumentNullException(nameof(payments));
        _maintenance = maintenance ?? throw new ArgumentNullException(nameof(maintenance));
        _audit = audit ?? throw new ArgumentNullException(nameof(audit));
    }

    public async Task<ExportResult> ExportAsync(
        string entity,
        ExportQuery query,
        CancellationToken cancellationToken = default)
    {
        var entityKey = ExportEntities.Normalize(entity);
        query ??= new ExportQuery();

        string[] headers;
        IEnumerable<object?[]> rows;

        switch (entityKey)
        {
            case "properties":
                {
                    var items = await GetAllRowsAsync(
                        (paging, token) => _properties.GetAllAsync(paging, token),
                        query,
                        cancellationToken);
                    headers = PropertyHeaders;
                    rows = items.Select(p => new object?[]
                    {
                    p.Id, p.Name, p.Description, p.AddressLine1, p.AddressLine2, p.City, p.State, p.Zip,
                    p.Country, p.CreatedAt, p.UpdatedAt
                    });
                    break;
                }
            case "tenants":
                {
                    var items = await GetAllRowsAsync(
                        (paging, token) => _tenants.GetAllAsync(paging, token),
                        query,
                        cancellationToken);
                    headers = TenantHeaders;
                    rows = items.Select(t => new object?[]
                    {
                    t.Id, t.FirstName, t.LastName, t.Email, t.Phone, t.CreatedAt, t.UpdatedAt
                    });
                    break;
                }
            case "units":
                {
                    var items = await GetAllRowsAsync(
                        (paging, token) => _units.GetAllAsync(paging, query.PropertyId, token),
                        query,
                        cancellationToken);
                    headers = UnitHeaders;
                    rows = items.Select(u => new object?[]
                    {
                    u.Id, u.PropertyId, u.UnitNumber, u.Bedrooms, u.Bathrooms, u.Rent, u.SizeSqFt, u.IsOccupied
                    });
                    break;
                }
            case "leases":
                {
                    var items = await GetAllRowsAsync(
                        (paging, token) => _leases.GetAllAsync(
                            paging,
                            query.UnitId,
                            query.TenantId,
                            query.Active,
                            token),
                        query,
                        cancellationToken);
                    headers = LeaseHeaders;
                    rows = items.Select(l => new object?[]
                    {
                    l.Id, l.UnitId, l.TenantId, l.StartDateUtc, l.EndDateUtc, l.MonthlyRent, l.SecurityDeposit,
                    l.IsActive, l.CreatedAtUtc, l.UpdatedAtUtc
                    });
                    break;
                }
            case "payments":
                {
                    var items = await GetPaymentsAsync(query, cancellationToken);
                    headers = PaymentHeaders;
                    rows = items.Select(p => new object?[]
                    {
                    p.Id, p.LeaseId, p.PaidOnUtc, p.Amount, p.Method, p.Reference, p.Notes
                    });
                    break;
                }
            case "maintenance":
                {
                    var items = await GetAllRowsAsync(
                        (paging, token) => _maintenance.GetAsync(
                            paging,
                            query.PropertyId,
                            query.UnitId,
                            query.TenantId,
                            token),
                        query,
                        cancellationToken);
                    headers = MaintenanceHeaders;
                    rows = items.Select(m => new object?[]
                    {
                    m.Id, m.PropertyId, m.UnitId, m.TenantId, m.Title, m.Description, m.Priority, m.Status,
                    m.CreatedAtUtc, m.UpdatedAtUtc
                    });
                    break;
                }
            case "audit":
                {
                    var items = await GetAllRowsAsync(
                        (paging, token) => _audit.GetPagedAsync(paging, query.Entity, token),
                        query,
                        cancellationToken);
                    headers = AuditHeaders;
                    rows = items.Select(a => new object?[]
                    {
                    a.Id, a.Actor, a.Action, a.EntityName, a.EntityId, a.Details, a.AtUtc
                    });
                    break;
                }
            default:
                throw new ArgumentException($"Unsupported export entity '{entity}'.", nameof(entity));
        }

        var fileName = $"{entityKey}-{DateTime.UtcNow.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}.csv";
        return new ExportResult(fileName, BuildCsv(headers, rows));
    }

    private static async Task<List<TDto>> GetAllRowsAsync<TDto>(
        Func<PagedQuery, CancellationToken, Task<PagedResult<TDto>>> loader,
        ExportQuery query,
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

        var rows = new List<TDto>();
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var page = await loader(paging, cancellationToken);
            rows.AddRange(page.Items);
            if (page.Items.Count == 0 || rows.Count >= page.Total) break;
            paging.Page++;
        }

        return rows;
    }

    private async Task<List<PaymentReadDto>> GetPaymentsAsync(
        ExportQuery query,
        CancellationToken cancellationToken)
    {
        if (query.LeaseId.HasValue)
            return await GetAllRowsAsync(
                (paging, token) => _payments.GetForLeaseAsync(paging, query.LeaseId.Value, token),
                query,
                cancellationToken);

        var normalized = new PagedQuery
        {
            Search = query.Search,
            SortBy = query.SortBy,
            SortDir = query.SortDir,
            Page = 1,
            PageSize = PageSize
        }.Normalize();

        if (normalized.SortBy is not (null or "amount" or "paidOnUtc" or "id"))
            throw new ArgumentException($"Invalid sortBy '{normalized.SortBy}'.", nameof(query));

        var payments = _uow.GetRepository<Payment>().Query().AsNoTracking();
        if (normalized.Search is not null)
        {
            var search = normalized.Search;
            payments = payments.Where(p =>
                p.Reference != null && p.Reference.Contains(search) ||
                p.Notes != null && p.Notes.Contains(search));
        }

        var descending = normalized.SortDir != "asc";
        var sorted = normalized.SortBy switch
        {
            "amount" => descending
                ? payments.OrderByDescending(p => p.Amount).ThenByDescending(p => p.Id)
                : payments.OrderBy(p => p.Amount).ThenBy(p => p.Id),
            "id" => descending ? payments.OrderByDescending(p => p.Id) : payments.OrderBy(p => p.Id),
            _ => descending
                ? payments.OrderByDescending(p => p.PaidOnUtc).ThenByDescending(p => p.Id)
                : payments.OrderBy(p => p.PaidOnUtc).ThenBy(p => p.Id)
        };

        return await sorted.Select(p => new PaymentReadDto
        {
            Id = p.Id,
            LeaseId = p.LeaseId,
            PaidOnUtc = p.PaidOnUtc,
            Amount = p.Amount,
            Method = p.Method,
            Reference = p.Reference,
            Notes = p.Notes
        }).ToListAsync(cancellationToken);
    }

    private static string BuildCsv(IReadOnlyList<string> headers, IEnumerable<object?[]> rows)
    {
        var builder = new StringBuilder();
        builder.Append(string.Join(",", headers.Select(Escape))).Append("\r\n");
        foreach (var row in rows)
            builder.Append(string.Join(",", row.Select(Escape))).Append("\r\n");
        return builder.ToString();
    }

    private static string Escape(object? value)
    {
        var text = Format(value);
        if (value is string && text.Length > 0 && "=+-@\t\r".Contains(text[0]))
            text = "'" + text;
        return text.IndexOfAny([',', '"', '\r', '\n']) >= 0
            ? "\"" + text.Replace("\"", "\"\"") + "\""
            : text;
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
