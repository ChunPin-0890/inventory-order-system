using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace InventoryOrderSystem.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddNumberSequences : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence(
                name: "OrderNumbers");

            migrationBuilder.CreateSequence(
                name: "PurchaseOrderNumbers");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropSequence(
                name: "OrderNumbers");

            migrationBuilder.DropSequence(
                name: "PurchaseOrderNumbers");
        }
    }
}
