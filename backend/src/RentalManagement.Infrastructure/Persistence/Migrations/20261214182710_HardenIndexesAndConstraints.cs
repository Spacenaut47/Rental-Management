using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RentalManagement.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class HardenIndexesAndConstraints : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Leases_UnitId",
                table: "Leases");

            migrationBuilder.CreateIndex(
                name: "IX_TenantInvitations_NormalizedEmail_AcceptedAtUtc_RevokedAtUtc_ExpiresAtUtc",
                table: "TenantInvitations",
                columns: new[] { "NormalizedEmail", "AcceptedAtUtc", "RevokedAtUtc", "ExpiresAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_MaintenanceRequests_Status",
                table: "MaintenanceRequests",
                column: "Status");

            migrationBuilder.CreateIndex(
                name: "IX_Leases_UnitId_IsActive_StartDateUtc_EndDateUtc",
                table: "Leases",
                columns: new[] { "UnitId", "IsActive", "StartDateUtc", "EndDateUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_LeaseAgreements_LeaseId_Version",
                table: "LeaseAgreements",
                columns: new[] { "LeaseId", "Version" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_TenantInvitations_NormalizedEmail_AcceptedAtUtc_RevokedAtUtc_ExpiresAtUtc",
                table: "TenantInvitations");

            migrationBuilder.DropIndex(
                name: "IX_MaintenanceRequests_Status",
                table: "MaintenanceRequests");

            migrationBuilder.DropIndex(
                name: "IX_Leases_UnitId_IsActive_StartDateUtc_EndDateUtc",
                table: "Leases");

            migrationBuilder.DropIndex(
                name: "IX_LeaseAgreements_LeaseId_Version",
                table: "LeaseAgreements");

            migrationBuilder.CreateIndex(
                name: "IX_Leases_UnitId",
                table: "Leases",
                column: "UnitId");
        }
    }
}
