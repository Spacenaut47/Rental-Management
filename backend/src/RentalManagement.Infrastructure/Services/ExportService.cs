using System.Globalization;
using System.Text;
using Microsoft.EntityFrameworkCore;
using RentalManagement.Application.Abstractions;
using RentalManagement.Application.Common;
using RentalManagement.Application.Contracts;
using RentalManagement.Application.Dtos.Audit;
using RentalManagement.Application.Dtos.Common;
using RentalManagement.Application.Dtos.Exports;
using RentalManagement.Application.Dtos.Leases;
using RentalManagement.Application.Dtos.Maintenance;
using RentalManagement.Application.Dtos.Payments;
using RentalManagement.Application.Dtos.Properties;
using RentalManagement.Application.Dtos.Tenants;
using RentalManagement.Application.Dtos.Units;
using RentalManagement.Application.Persistence;
using RentalManagement.Infrastructure.Persistence;

namespace RentalManagement.Infrastructure.Services;

/// <summary>
/// Streams CSV exports from the database directly. Each export runs inside a
/// single transaction snapshot and counts the matching rows once, then pages
/// through them without buffering the full result set or the CSV document.
/// </summary>
public sealed class ExportService : IExportService
{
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

    private readonly AppDbContext _db;
    private readonly IUnitOfWork _uow;
    private readonly TimeProvider _timeProvider;
    private readonly int _maxExportRows;

    public ExportService(
        AppDbContext db,
        IUnitOfWork uow,
        TimeProvider timeProvider,
        ExportOptions options)
    {
        _db = db ?? throw new ArgumentNullException(nameof(db));
        _uow = uow ?? throw new ArgumentNullException(nameof(uow));
        _timeProvider = timeProvider ?? throw new ArgumentNullException(nameof(timeProvider));
        ArgumentNullException.ThrowIfNull(options);

        _maxExportRows = options.MaxRows > 0 ? options.MaxRows : DefaultMaxExportRows;
    }

    public Task<string> ExportAsync(
        string entity,
        ExportQuery query,
        Stream output,
        CancellationToken cancellationToken = default)
    {
        var entityKey = ExportEntities.Normalize(entity);
        query ??= new ExportQuery();
        ArgumentNullException.ThrowIfNull(output);

        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var fileName = $"{entityKey}-{now.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}.csv";

        // Run the whole export in a single transaction so every page reads the
        // same database snapshot. Without it, concurrent inserts/deletes
        // between page requests could change the row count mid-stream (after
        // the response has started, when a limit error can no longer be
        // returned cleanly) and offset pagination could skip or duplicate rows.
        return _uow.ExecuteInReadTransactionAsync(async ct =>
        {
            // Rows are written one page at a time so neither the full result
            // set nor the complete CSV document is ever held in memory.
            await using var writer = new StreamWriter(output, new UTF8Encoding(false), leaveOpen: true);

            switch (entityKey)
            {
                case "properties":
                    await WritePagedAsync(
                        PropertyHeaders,
                        BuildPropertiesQuery(query),
                        p => new object?[]
                        {
                            p.Id, p.Name, p.Description, p.AddressLine1, p.AddressLine2, p.City, p.State, p.Zip,
                            p.Country, p.CreatedAt, p.UpdatedAt
                        },
                        writer,
                        ct);
                    break;
                case "tenants":
                    await WritePagedAsync(
                        TenantHeaders,
                        BuildTenantsQuery(query),
                        t => new object?[]
                        {
                            t.Id, t.FirstName, t.LastName, t.Email, t.Phone, t.CreatedAt, t.UpdatedAt
                        },
                        writer,
                        ct);
                    break;
                case "units":
                    await WritePagedAsync(
                        UnitHeaders,
                        BuildUnitsQuery(query, now),
                        u => new object?[]
                        {
                            u.Id, u.PropertyId, u.UnitNumber, u.Bedrooms, u.Bathrooms, u.Rent, u.SizeSqFt, u.IsOccupied
                        },
                        writer,
                        ct);
                    break;
                case "leases":
                    await WritePagedAsync(
                        LeaseHeaders,
                        BuildLeasesQuery(query, now),
                        l => new object?[]
                        {
                            l.Id, l.UnitId, l.TenantId, l.StartDateUtc, l.EndDateUtc, l.MonthlyRent, l.SecurityDeposit,
                            l.IsActive, l.CreatedAtUtc, l.UpdatedAtUtc
                        },
                        writer,
                        ct);
                    break;
                case "payments":
                    await EnsureLeaseExistsAsync(query.LeaseId, ct);
                    await WritePagedAsync(
                        PaymentHeaders,
                        BuildPaymentsQuery(query),
                        p => new object?[]
                        {
                            p.Id, p.LeaseId, p.PaidOnUtc, p.Amount, p.Method, p.Reference, p.Notes
                        },
                        writer,
                        ct);
                    break;
                case "maintenance":
                    await WritePagedAsync(
                        MaintenanceHeaders,
                        BuildMaintenanceQuery(query),
                        m => new object?[]
                        {
                            m.Id, m.PropertyId, m.UnitId, m.TenantId, m.Title, m.Description, m.Priority, m.Status,
                            m.CreatedAtUtc, m.UpdatedAtUtc
                        },
                        writer,
                        ct);
                    break;
                case "audit":
                    await WritePagedAsync(
                        AuditHeaders,
                        BuildAuditQuery(query),
                        a => new object?[]
                        {
                            a.Id, a.Actor, a.Action, a.EntityName, a.EntityId, a.Details, a.AtUtc
                        },
                        writer,
                        ct);
                    break;
                default:
                    throw new ArgumentException($"Unsupported export entity '{entity}'.", nameof(entity));
            }

            await writer.FlushAsync(ct);
            return fileName;
        }, cancellationToken);
    }

    private async Task WritePagedAsync<TDto>(
        string[] headers,
        IQueryable<TDto> rows,
        Func<TDto, object?[]> mapRow,
        StreamWriter writer,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();

        // Count once, before anything is written. The surrounding transaction
        // snapshot keeps the total consistent across pages, so termination
        // never depends on a recount that could drift.
        var total = await rows.CountAsync(cancellationToken);
        EnsureWithinRowLimit(total);

        await WriteRowAsync(headers, writer, cancellationToken);

        var rowsWritten = 0;
        await foreach (var item in rows.AsAsyncEnumerable().WithCancellation(cancellationToken))
        {
            cancellationToken.ThrowIfCancellationRequested();
            await WriteRowAsync(mapRow(item), writer, cancellationToken);
            if (++rowsWritten >= total) break;
        }
    }

    private void EnsureWithinRowLimit(int totalRows)
    {
        if (totalRows > _maxExportRows)
            throw new InvalidOperationException(
                $"Export exceeds the maximum permitted row count of {_maxExportRows}. Refine the filters and try again.");
    }

    private async Task EnsureLeaseExistsAsync(int? leaseId, CancellationToken cancellationToken)
    {
        if (leaseId.HasValue &&
            !await _db.Leases.AnyAsync(l => l.Id == leaseId.Value, cancellationToken))
        {
            throw new KeyNotFoundException($"Lease {leaseId.Value} does not exist.");
        }
    }

    private IQueryable<PropertyReadDto> BuildPropertiesQuery(ExportQuery query)
    {
        var paging = Normalize(query);
        var source = _db.Properties.AsNoTracking();

        if (paging.Search is not null)
        {
            var search = paging.Search;
            source = source.Where(p =>
                p.Name.Contains(search) ||
                p.AddressLine1.Contains(search) ||
                p.City.Contains(search) ||
                p.State.Contains(search) ||
                p.Country.Contains(search));
        }

        var descending = Descending(paging);
        source = paging.SortBy switch
        {
            null => descending
                ? source.OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
                : source.OrderBy(p => p.CreatedAt).ThenBy(p => p.Id),
            "name" => descending
                ? source.OrderByDescending(p => p.Name).ThenByDescending(p => p.Id)
                : source.OrderBy(p => p.Name).ThenBy(p => p.Id),
            "city" => descending
                ? source.OrderByDescending(p => p.City).ThenByDescending(p => p.Id)
                : source.OrderBy(p => p.City).ThenBy(p => p.Id),
            "createdAt" => descending
                ? source.OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
                : source.OrderBy(p => p.CreatedAt).ThenBy(p => p.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        return source.Select(p => new PropertyReadDto
        {
            Id = p.Id,
            Name = p.Name,
            Description = p.Description,
            AddressLine1 = p.AddressLine1,
            AddressLine2 = p.AddressLine2,
            City = p.City,
            State = p.State,
            Zip = p.Zip,
            Country = p.Country,
            CreatedAt = p.CreatedAt,
            UpdatedAt = p.UpdatedAt
        });
    }

    private IQueryable<TenantReadDto> BuildTenantsQuery(ExportQuery query)
    {
        var paging = Normalize(query);
        var source = _db.Tenants.AsNoTracking();

        if (paging.Search is not null)
        {
            var search = paging.Search;
            var normalized = search.ToUpperInvariant();
            source = source.Where(t =>
                t.FirstName.Contains(search) ||
                t.LastName.Contains(search) ||
                t.NormalizedEmail.Contains(normalized));
        }

        var descending = Descending(paging);
        source = paging.SortBy switch
        {
            null => descending
                ? source.OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Id)
                : source.OrderBy(t => t.CreatedAt).ThenBy(t => t.Id),
            "firstName" => descending
                ? source.OrderByDescending(t => t.FirstName).ThenByDescending(t => t.Id)
                : source.OrderBy(t => t.FirstName).ThenBy(t => t.Id),
            "lastName" => descending
                ? source.OrderByDescending(t => t.LastName).ThenByDescending(t => t.Id)
                : source.OrderBy(t => t.LastName).ThenBy(t => t.Id),
            "email" => descending
                ? source.OrderByDescending(t => t.Email).ThenByDescending(t => t.Id)
                : source.OrderBy(t => t.Email).ThenBy(t => t.Id),
            "createdAt" => descending
                ? source.OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Id)
                : source.OrderBy(t => t.CreatedAt).ThenBy(t => t.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        return source.Select(t => new TenantReadDto
        {
            Id = t.Id,
            FirstName = t.FirstName,
            LastName = t.LastName,
            Email = t.Email,
            Phone = t.Phone,
            CreatedAt = t.CreatedAt,
            UpdatedAt = t.UpdatedAt
        });
    }

    private IQueryable<UnitReadDto> BuildUnitsQuery(ExportQuery query, DateTime now)
    {
        var paging = Normalize(query);
        var source = _db.Units.AsNoTracking();

        if (query.PropertyId.HasValue)
            source = source.Where(u => u.PropertyId == query.PropertyId.Value);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            source = source.Where(u => u.UnitNumber.Contains(search));
        }

        var descending = Descending(paging);
        source = paging.SortBy switch
        {
            null => descending
                ? source.OrderByDescending(u => u.Id).ThenByDescending(u => u.Id)
                : source.OrderBy(u => u.Id).ThenBy(u => u.Id),
            "unitNumber" => descending
                ? source.OrderByDescending(u => u.UnitNumber).ThenByDescending(u => u.Id)
                : source.OrderBy(u => u.UnitNumber).ThenBy(u => u.Id),
            "rent" => descending
                ? source.OrderByDescending(u => u.Rent).ThenByDescending(u => u.Id)
                : source.OrderBy(u => u.Rent).ThenBy(u => u.Id),
            "id" => descending
                ? source.OrderByDescending(u => u.Id).ThenByDescending(u => u.Id)
                : source.OrderBy(u => u.Id).ThenBy(u => u.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        return source.Select(u => new UnitReadDto
        {
            Id = u.Id,
            PropertyId = u.PropertyId,
            UnitNumber = u.UnitNumber,
            Bedrooms = u.Bedrooms,
            Bathrooms = u.Bathrooms,
            Rent = u.Rent,
            SizeSqFt = u.SizeSqFt,
            IsOccupied = u.Leases.Any(l =>
                l.IsActive &&
                l.StartDateUtc <= now &&
                l.EndDateUtc > now)
        });
    }

    private IQueryable<LeaseReadDto> BuildLeasesQuery(ExportQuery query, DateTime now)
    {
        var paging = Normalize(query);
        var source = _db.Leases.AsNoTracking();

        if (query.UnitId.HasValue) source = source.Where(l => l.UnitId == query.UnitId.Value);
        if (query.TenantId.HasValue) source = source.Where(l => l.LeaseTenants.Any(lt => lt.TenantId == query.TenantId.Value));

        if (query.Active.HasValue)
        {
            source = query.Active.Value
                ? source.Where(l => l.IsActive && l.StartDateUtc <= now && now < l.EndDateUtc)
                : source.Where(l => !l.IsActive || l.StartDateUtc > now || now >= l.EndDateUtc);
        }

        if (paging.Search is not null)
        {
            var search = paging.Search;
            source = source.Where(l =>
                l.LeaseTenants.Any(lt =>
                    lt.Tenant!.FirstName.Contains(search) ||
                    lt.Tenant!.LastName.Contains(search) ||
                    lt.Tenant!.Email.Contains(search)) ||
                l.Unit!.UnitNumber.Contains(search));
        }

        var descending = Descending(paging);
        source = paging.SortBy switch
        {
            null => descending
                ? source.OrderByDescending(l => l.CreatedAtUtc).ThenByDescending(l => l.Id)
                : source.OrderBy(l => l.CreatedAtUtc).ThenBy(l => l.Id),
            "startDateUtc" => descending
                ? source.OrderByDescending(l => l.StartDateUtc).ThenByDescending(l => l.Id)
                : source.OrderBy(l => l.StartDateUtc).ThenBy(l => l.Id),
            "endDateUtc" => descending
                ? source.OrderByDescending(l => l.EndDateUtc).ThenByDescending(l => l.Id)
                : source.OrderBy(l => l.EndDateUtc).ThenBy(l => l.Id),
            "monthlyRent" => descending
                ? source.OrderByDescending(l => l.MonthlyRent).ThenByDescending(l => l.Id)
                : source.OrderBy(l => l.MonthlyRent).ThenBy(l => l.Id),
            "createdAtUtc" => descending
                ? source.OrderByDescending(l => l.CreatedAtUtc).ThenByDescending(l => l.Id)
                : source.OrderBy(l => l.CreatedAtUtc).ThenBy(l => l.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        return source.Select(l => new LeaseReadDto
        {
            Id = l.Id,
            UnitId = l.UnitId,
            TenantId = l.LeaseTenants
                .OrderBy(lt => lt.Role)
                .ThenBy(lt => lt.TenantId)
                .Select(lt => lt.TenantId)
                .FirstOrDefault(),
            StartDateUtc = l.StartDateUtc,
            EndDateUtc = l.EndDateUtc,
            MonthlyRent = l.MonthlyRent,
            SecurityDeposit = l.SecurityDeposit,
            IsActive = l.IsActive && l.StartDateUtc <= now && l.EndDateUtc > now,
            StoredIsActive = l.IsActive,
            CreatedAtUtc = l.CreatedAtUtc,
            UpdatedAtUtc = l.UpdatedAtUtc
        });
    }

    private IQueryable<PaymentReadDto> BuildPaymentsQuery(ExportQuery query)
    {
        var paging = Normalize(query);
        var source = _db.Payments.AsNoTracking();

        if (query.PropertyId.HasValue)
            source = source.Where(p => p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.PropertyId == query.PropertyId.Value);
        if (query.LeaseId.HasValue)
            source = source.Where(p => p.LeaseId == query.LeaseId.Value);
        if (query.TenantId.HasValue)
            source = source.Where(p => p.Lease != null && p.Lease.LeaseTenants.Any(lt => lt.TenantId == query.TenantId.Value));
        if (query.Method.HasValue)
            source = source.Where(p => p.Method == query.Method.Value);
        if (query.FromUtc.HasValue)
            source = source.Where(p => p.PaidOnUtc >= query.FromUtc.Value);
        if (query.ToUtc.HasValue)
            source = source.Where(p => p.PaidOnUtc <= query.ToUtc.Value);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            source = source.Where(p =>
                (p.Reference != null && p.Reference.Contains(search)) ||
                (p.Notes != null && p.Notes.Contains(search)) ||
                (p.Lease != null && p.Lease.LeaseTenants.Any(lt =>
                    lt.Tenant != null && (lt.Tenant.FirstName.Contains(search) || lt.Tenant.LastName.Contains(search)))) ||
                (p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.UnitNumber.Contains(search)) ||
                (p.Lease != null && p.Lease.Unit != null && p.Lease.Unit.Property != null &&
                    p.Lease.Unit.Property.Name.Contains(search)));
        }

        var descending = Descending(paging);
        source = paging.SortBy switch
        {
            null => descending
                ? source.OrderByDescending(p => p.PaidOnUtc).ThenByDescending(p => p.Id)
                : source.OrderBy(p => p.PaidOnUtc).ThenBy(p => p.Id),
            "amount" => descending
                ? source.OrderByDescending(p => p.Amount).ThenByDescending(p => p.Id)
                : source.OrderBy(p => p.Amount).ThenBy(p => p.Id),
            "paidOnUtc" => descending
                ? source.OrderByDescending(p => p.PaidOnUtc).ThenByDescending(p => p.Id)
                : source.OrderBy(p => p.PaidOnUtc).ThenBy(p => p.Id),
            "id" => descending
                ? source.OrderByDescending(p => p.Id).ThenByDescending(p => p.Id)
                : source.OrderBy(p => p.Id).ThenBy(p => p.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        return source.Select(p => new PaymentReadDto
        {
            Id = p.Id,
            LeaseId = p.LeaseId,
            PaidOnUtc = p.PaidOnUtc,
            Amount = p.Amount,
            Method = p.Method,
            Reference = p.Reference,
            Notes = p.Notes
        });
    }

    private IQueryable<MaintenanceReadDto> BuildMaintenanceQuery(ExportQuery query)
    {
        var paging = Normalize(query);
        var source = _db.MaintenanceRequests.AsNoTracking();

        if (query.PropertyId.HasValue) source = source.Where(m => m.PropertyId == query.PropertyId.Value);
        if (query.UnitId.HasValue) source = source.Where(m => m.UnitId == query.UnitId.Value);
        if (query.TenantId.HasValue) source = source.Where(m => m.TenantId == query.TenantId.Value);

        if (paging.Search is not null)
        {
            var search = paging.Search;
            source = source.Where(m =>
                m.Title.Contains(search) ||
                m.Description != null && m.Description.Contains(search));
        }

        var descending = Descending(paging);
        source = paging.SortBy switch
        {
            null => descending
                ? source.OrderByDescending(m => m.CreatedAtUtc).ThenByDescending(m => m.Id)
                : source.OrderBy(m => m.CreatedAtUtc).ThenBy(m => m.Id),
            "title" => descending
                ? source.OrderByDescending(m => m.Title).ThenByDescending(m => m.Id)
                : source.OrderBy(m => m.Title).ThenBy(m => m.Id),
            "priority" => descending
                ? source.OrderByDescending(m => m.Priority).ThenByDescending(m => m.Id)
                : source.OrderBy(m => m.Priority).ThenBy(m => m.Id),
            "status" => descending
                ? source.OrderByDescending(m => m.Status).ThenByDescending(m => m.Id)
                : source.OrderBy(m => m.Status).ThenBy(m => m.Id),
            "createdAtUtc" => descending
                ? source.OrderByDescending(m => m.CreatedAtUtc).ThenByDescending(m => m.Id)
                : source.OrderBy(m => m.CreatedAtUtc).ThenBy(m => m.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        return source.Select(m => new MaintenanceReadDto
        {
            Id = m.Id,
            PropertyId = m.PropertyId,
            UnitId = m.UnitId,
            TenantId = m.TenantId,
            Title = m.Title,
            Description = m.Description,
            Priority = m.Priority,
            Status = m.Status,
            CreatedAtUtc = m.CreatedAtUtc,
            UpdatedAtUtc = m.UpdatedAtUtc
        });
    }

    private IQueryable<AuditLogReadDto> BuildAuditQuery(ExportQuery query)
    {
        var paging = Normalize(query);
        var source = _db.AuditLogs.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(query.Entity))
            source = source.Where(a => a.EntityName == query.Entity.Trim());

        if (paging.Search is not null)
        {
            var search = paging.Search;
            source = source.Where(a =>
                a.Actor.Contains(search) ||
                a.Action.Contains(search) ||
                a.EntityName.Contains(search) ||
                a.Details != null && a.Details.Contains(search));
        }

        var descending = Descending(paging);
        source = paging.SortBy switch
        {
            null => descending
                ? source.OrderByDescending(a => a.AtUtc).ThenByDescending(a => a.Id)
                : source.OrderBy(a => a.AtUtc).ThenBy(a => a.Id),
            "actor" => descending
                ? source.OrderByDescending(a => a.Actor).ThenByDescending(a => a.Id)
                : source.OrderBy(a => a.Actor).ThenBy(a => a.Id),
            "action" => descending
                ? source.OrderByDescending(a => a.Action).ThenByDescending(a => a.Id)
                : source.OrderBy(a => a.Action).ThenBy(a => a.Id),
            "entityName" => descending
                ? source.OrderByDescending(a => a.EntityName).ThenByDescending(a => a.Id)
                : source.OrderBy(a => a.EntityName).ThenBy(a => a.Id),
            "atUtc" => descending
                ? source.OrderByDescending(a => a.AtUtc).ThenByDescending(a => a.Id)
                : source.OrderBy(a => a.AtUtc).ThenBy(a => a.Id),
            _ => throw new ArgumentException($"Invalid sortBy '{paging.SortBy}'.")
        };

        return source.Select(a => new AuditLogReadDto
        {
            Id = a.Id,
            Actor = a.Actor,
            Action = a.Action,
            EntityName = a.EntityName,
            EntityId = a.EntityId,
            Details = a.Details,
            AtUtc = a.AtUtc
        });
    }

    private static PagedQuery Normalize(ExportQuery query) =>
        new PagedQuery
        {
            Search = query.Search,
            SortBy = query.SortBy,
            SortDir = query.SortDir,
            Page = 1,
            PageSize = 1
        }.Normalize();

    private static bool Descending(PagedQuery paging) =>
        paging.SortDir is not null
            ? paging.SortDir == "desc"
            : paging.SortBy is null;

    private static async Task WriteRowAsync(
        IEnumerable<object?> values,
        TextWriter writer,
        CancellationToken cancellationToken)
    {
        await writer.WriteAsync(string.Join(",", values.Select(Escape)).AsMemory(), cancellationToken);
        await writer.WriteAsync("\r\n".AsMemory(), cancellationToken);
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
    /// Full-width Unicode variants of the ASCII markers are included because
    /// some locales interpret them as formulas too.
    /// </summary>
    private static bool IsFormulaRisk(string text)
    {
        if (text.Length > 0 && text[0] is '\t' or '\r' or '\n')
            return true;

        var index = 0;
        while (index < text.Length && (char.IsWhiteSpace(text[index]) || char.IsControl(text[index])))
            index++;

        return index < text.Length && "=+-@\uFF1D\uFF0B\uFF0D\uFF20".Contains(text[index]);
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
