using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LootSingles.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOrderFulfillmentType : Migration
    {
        // FulfillmentType.Shipping as it is stored.
        private const int Shipping = 2;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Orders already here count as shipping orders; the next update from TCGplayer corrects
            // any that are pickups. The column keeps the default for the previous version of the app, which a failed release restores and
            // which doesn't know the column. This version always sends a type.
            migrationBuilder.AddColumn<int>(
                name: "FulfillmentType",
                table: "Orders",
                type: "int",
                nullable: false,
                defaultValue: Shipping
            );

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "OrderedAt",
                table: "Orders",
                type: "datetimeoffset",
                nullable: true
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "FulfillmentType", table: "Orders");

            migrationBuilder.DropColumn(name: "OrderedAt", table: "Orders");
        }
    }
}
