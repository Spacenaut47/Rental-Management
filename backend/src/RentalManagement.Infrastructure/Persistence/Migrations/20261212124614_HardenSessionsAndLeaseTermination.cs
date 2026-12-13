using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RentalManagement.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class HardenSessionsAndLeaseTermination : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SecurityStamp",
                table: "Users",
                type: "TEXT",
                nullable: false,
                defaultValue: "");

            // Give existing accounts a unique stamp so tokens issued before
            // this migration are treated as revoked.
            migrationBuilder.Sql(
                "UPDATE Users SET SecurityStamp = lower(hex(randomblob(16))) WHERE SecurityStamp = '';");

            migrationBuilder.AddColumn<DateTime>(
                name: "TerminatedAtUtc",
                table: "Leases",
                type: "TEXT",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SecurityStamp",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "TerminatedAtUtc",
                table: "Leases");
        }
    }
}
