using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RentalManagement.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261223171845_Phase2DomainCoreLedgerAndTenancy : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "LeaseTenants",
            columns: table => new
            {
                LeaseId = table.Column<int>(type: "INTEGER", nullable: false),
                TenantId = table.Column<int>(type: "INTEGER", nullable: false),
                Role = table.Column<int>(type: "INTEGER", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_LeaseTenants", x => new { x.LeaseId, x.TenantId });
                table.ForeignKey(
                    name: "FK_LeaseTenants_Leases_LeaseId",
                    column: x => x.LeaseId,
                    principalTable: "Leases",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_LeaseTenants_Tenants_TenantId",
                    column: x => x.TenantId,
                    principalTable: "Tenants",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.Sql("""
            INSERT OR IGNORE INTO LeaseTenants (LeaseId, TenantId, Role)
            SELECT Id, TenantId, 1 FROM Leases WHERE TenantId IS NOT NULL;
            """);

        migrationBuilder.DropForeignKey(
            name: "FK_Leases_Tenants_TenantId",
            table: "Leases");

        migrationBuilder.DropIndex(
            name: "IX_Leases_TenantId_StartDateUtc",
            table: "Leases");

        migrationBuilder.DropColumn(
            name: "IsOccupied",
            table: "Units");

        migrationBuilder.DropColumn(
            name: "TenantId",
            table: "Leases");

        migrationBuilder.AddColumn<Guid>(
            name: "ConcurrencyStamp",
            table: "Units",
            type: "TEXT",
            nullable: false,
            defaultValue: new Guid("00000000-0000-0000-0000-000000000001"));

        migrationBuilder.AddColumn<Guid>(
            name: "ConcurrencyStamp",
            table: "Leases",
            type: "TEXT",
            nullable: false,
            defaultValue: new Guid("00000000-0000-0000-0000-000000000001"));

        migrationBuilder.Sql("""
            UPDATE Units SET ConcurrencyStamp = lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6)));
            UPDATE Leases SET ConcurrencyStamp = lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6)));
            """);

        migrationBuilder.CreateTable(
            name: "IdempotencyRecords",
            columns: table => new
            {
                Id = table.Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                Key = table.Column<string>(type: "TEXT", maxLength: 128, nullable: false),
                Actor = table.Column<string>(type: "TEXT", maxLength: 128, nullable: false),
                Endpoint = table.Column<string>(type: "TEXT", maxLength: 128, nullable: false),
                RequestHash = table.Column<string>(type: "TEXT", maxLength: 64, nullable: false),
                StatusCode = table.Column<int>(type: "INTEGER", nullable: false),
                ResponseBody = table.Column<string>(type: "TEXT", nullable: false),
                CreatedAtUtc = table.Column<DateTime>(type: "TEXT", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_IdempotencyRecords", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "RentInvoices",
            columns: table => new
            {
                Id = table.Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                LeaseId = table.Column<int>(type: "INTEGER", nullable: false),
                Type = table.Column<int>(type: "INTEGER", nullable: false),
                BillingPeriodStart = table.Column<DateOnly>(type: "TEXT", nullable: false),
                BillingPeriodEnd = table.Column<DateOnly>(type: "TEXT", nullable: false),
                DueDate = table.Column<DateOnly>(type: "TEXT", nullable: false),
                Amount = table.Column<decimal>(type: "TEXT", precision: 18, scale: 2, nullable: false),
                Status = table.Column<int>(type: "INTEGER", nullable: false),
                Description = table.Column<string>(type: "TEXT", maxLength: 500, nullable: true),
                CreatedAtUtc = table.Column<DateTime>(type: "TEXT", nullable: false),
                VoidedAtUtc = table.Column<DateTime>(type: "TEXT", nullable: true),
                ConcurrencyStamp = table.Column<Guid>(type: "TEXT", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_RentInvoices", x => x.Id);
                table.ForeignKey(
                    name: "FK_RentInvoices_Leases_LeaseId",
                    column: x => x.LeaseId,
                    principalTable: "Leases",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "PaymentAllocations",
            columns: table => new
            {
                Id = table.Column<int>(type: "INTEGER", nullable: false)
                    .Annotation("Sqlite:Autoincrement", true),
                PaymentId = table.Column<int>(type: "INTEGER", nullable: false),
                RentInvoiceId = table.Column<int>(type: "INTEGER", nullable: false),
                Amount = table.Column<decimal>(type: "TEXT", precision: 18, scale: 2, nullable: false),
                AllocatedAtUtc = table.Column<DateTime>(type: "TEXT", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PaymentAllocations", x => x.Id);
                table.ForeignKey(
                    name: "FK_PaymentAllocations_Payments_PaymentId",
                    column: x => x.PaymentId,
                    principalTable: "Payments",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_PaymentAllocations_RentInvoices_RentInvoiceId",
                    column: x => x.RentInvoiceId,
                    principalTable: "RentInvoices",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.Sql("""
            WITH lease_totals AS (
                SELECT l.Id AS LeaseId,
                       l.StartDateUtc,
                       l.EndDateUtc,
                       l.CreatedAtUtc,
                       ROUND(COALESCE((SELECT SUM(p.Amount) FROM Payments p WHERE p.LeaseId = l.Id), 0), 2) AS PaidTotal,
                       ROUND(
                           MAX(
                               1,
                               (CAST(strftime('%Y', CASE WHEN datetime('now') < l.EndDateUtc THEN datetime('now') ELSE l.EndDateUtc END) AS INTEGER) - CAST(strftime('%Y', l.StartDateUtc) AS INTEGER)) * 12
                               + (CAST(strftime('%m', CASE WHEN datetime('now') < l.EndDateUtc THEN datetime('now') ELSE l.EndDateUtc END) AS INTEGER) - CAST(strftime('%m', l.StartDateUtc) AS INTEGER))
                               + 1
                           ) * CAST(l.MonthlyRent AS REAL),
                           2
                       ) AS AccruedTotal
                FROM Leases l
                WHERE EXISTS (SELECT 1 FROM Payments p WHERE p.LeaseId = l.Id)
            )
            INSERT INTO RentInvoices (LeaseId, Type, BillingPeriodStart, BillingPeriodEnd, DueDate, Amount, Status, Description, CreatedAtUtc, ConcurrencyStamp)
            SELECT lt.LeaseId,
                   1,
                   substr(lt.StartDateUtc, 1, 10),
                   substr(lt.EndDateUtc, 1, 10),
                   substr(lt.StartDateUtc, 1, 10),
                   MAX(lt.AccruedTotal, lt.PaidTotal),
                   CASE
                       WHEN lt.PaidTotal >= MAX(lt.AccruedTotal, lt.PaidTotal) THEN 3
                       WHEN lt.PaidTotal > 0 THEN 2
                       ELSE 1
                   END,
                   'Backfilled historical rent balance',
                   lt.CreatedAtUtc,
                   lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6)))
            FROM lease_totals lt;

            INSERT INTO PaymentAllocations (PaymentId, RentInvoiceId, Amount, AllocatedAtUtc)
            SELECT p.Id, ri.Id, p.Amount, p.PaidOnUtc
            FROM Payments p
            INNER JOIN RentInvoices ri ON ri.LeaseId = p.LeaseId AND ri.Description = 'Backfilled historical rent balance';
            """);

        migrationBuilder.AddColumn<int>(
            name: "PreferredInvoiceId",
            table: "Payments",
            type: "INTEGER",
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_IdempotencyRecords_Key_Actor_Endpoint",
            table: "IdempotencyRecords",
            columns: new[] { "Key", "Actor", "Endpoint" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_LeaseTenants_TenantId_LeaseId",
            table: "LeaseTenants",
            columns: new[] { "TenantId", "LeaseId" });

        migrationBuilder.CreateIndex(
            name: "IX_PaymentAllocations_PaymentId_RentInvoiceId",
            table: "PaymentAllocations",
            columns: new[] { "PaymentId", "RentInvoiceId" });

        migrationBuilder.CreateIndex(
            name: "IX_PaymentAllocations_RentInvoiceId",
            table: "PaymentAllocations",
            column: "RentInvoiceId");

        migrationBuilder.CreateIndex(
            name: "IX_RentInvoices_LeaseId_DueDate_Status",
            table: "RentInvoices",
            columns: new[] { "LeaseId", "DueDate", "Status" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "IdempotencyRecords");

        migrationBuilder.DropTable(
            name: "LeaseTenants");

        migrationBuilder.DropTable(
            name: "PaymentAllocations");

        migrationBuilder.DropTable(
            name: "RentInvoices");

        migrationBuilder.DropColumn(
            name: "ConcurrencyStamp",
            table: "Units");

        migrationBuilder.DropColumn(
            name: "ConcurrencyStamp",
            table: "Leases");

        migrationBuilder.DropColumn(
            name: "PreferredInvoiceId",
            table: "Payments");

        migrationBuilder.AddColumn<bool>(
            name: "IsOccupied",
            table: "Units",
            type: "INTEGER",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<int>(
            name: "TenantId",
            table: "Leases",
            type: "INTEGER",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.CreateIndex(
            name: "IX_Leases_TenantId_StartDateUtc",
            table: "Leases",
            columns: new[] { "TenantId", "StartDateUtc" });

        migrationBuilder.AddForeignKey(
            name: "FK_Leases_Tenants_TenantId",
            table: "Leases",
            column: "TenantId",
            principalTable: "Tenants",
            principalColumn: "Id",
            onDelete: ReferentialAction.Restrict);
    }
}
