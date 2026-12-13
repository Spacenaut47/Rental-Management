using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RentalManagement.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQueryIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Payments_LeaseId",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_MaintenanceRequests_TenantId",
                table: "MaintenanceRequests");

            migrationBuilder.DropIndex(
                name: "IX_Leases_TenantId",
                table: "Leases");

            migrationBuilder.CreateIndex(
                name: "IX_Payments_LeaseId_PaidOnUtc",
                table: "Payments",
                columns: new[] { "LeaseId", "PaidOnUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_Payments_PaidOnUtc_Amount",
                table: "Payments",
                columns: new[] { "PaidOnUtc", "Amount" });

            migrationBuilder.CreateIndex(
                name: "IX_MaintenanceRequests_PropertyId_CreatedAtUtc",
                table: "MaintenanceRequests",
                columns: new[] { "PropertyId", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_MaintenanceRequests_TenantId_CreatedAtUtc",
                table: "MaintenanceRequests",
                columns: new[] { "TenantId", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_Leases_TenantId_StartDateUtc",
                table: "Leases",
                columns: new[] { "TenantId", "StartDateUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditLogs_AtUtc",
                table: "AuditLogs",
                column: "AtUtc");

            migrationBuilder.CreateIndex(
                name: "IX_AuditLogs_EntityName_AtUtc",
                table: "AuditLogs",
                columns: new[] { "EntityName", "AtUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Payments_LeaseId_PaidOnUtc",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_Payments_PaidOnUtc_Amount",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_MaintenanceRequests_PropertyId_CreatedAtUtc",
                table: "MaintenanceRequests");

            migrationBuilder.DropIndex(
                name: "IX_MaintenanceRequests_TenantId_CreatedAtUtc",
                table: "MaintenanceRequests");

            migrationBuilder.DropIndex(
                name: "IX_Leases_TenantId_StartDateUtc",
                table: "Leases");

            migrationBuilder.DropIndex(
                name: "IX_AuditLogs_AtUtc",
                table: "AuditLogs");

            migrationBuilder.DropIndex(
                name: "IX_AuditLogs_EntityName_AtUtc",
                table: "AuditLogs");

            migrationBuilder.CreateIndex(
                name: "IX_Payments_LeaseId",
                table: "Payments",
                column: "LeaseId");

            migrationBuilder.CreateIndex(
                name: "IX_MaintenanceRequests_TenantId",
                table: "MaintenanceRequests",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_Leases_TenantId",
                table: "Leases",
                column: "TenantId");
        }
    }
}
