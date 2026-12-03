using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Erudi.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class CardSources : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "source_card_id",
                table: "cards",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_cards_source_card_id",
                table: "cards",
                column: "source_card_id");

            migrationBuilder.AddForeignKey(
                name: "fk_cards_cards_source_card_id",
                table: "cards",
                column: "source_card_id",
                principalTable: "cards",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_cards_cards_source_card_id",
                table: "cards");

            migrationBuilder.DropIndex(
                name: "ix_cards_source_card_id",
                table: "cards");

            migrationBuilder.DropColumn(
                name: "source_card_id",
                table: "cards");
        }
    }
}
