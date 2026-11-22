using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Erudi.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class LearnerMilestones : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "learner_milestones",
                columns: table => new
                {
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    decks_created = table.Column<int>(type: "integer", nullable: false),
                    cards_written = table.Column<int>(type: "integer", nullable: false),
                    decks_published = table.Column<int>(type: "integer", nullable: false),
                    learners_reached = table.Column<int>(type: "integer", nullable: false),
                    public_decks_used = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_learner_milestones", x => x.user_id);
                    table.ForeignKey(
                        name: "fk_learner_milestones_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            // Starts every learner from what is still there. Copies and their cards count as
            // created here: nothing tells them apart anymore, and later ones are not counted.
            migrationBuilder.Sql(
                """
                INSERT INTO learner_milestones (user_id, decks_created, cards_written, decks_published, learners_reached, public_decks_used)
                SELECT u.id,
                    (SELECT count(*) FROM decks d WHERE d.owner_id = u.id),
                    (SELECT count(*) FROM cards c JOIN decks d ON d.id = c.deck_id WHERE d.owner_id = u.id),
                    (SELECT count(*) FROM deck_publications p JOIN decks d ON d.id = p.deck_id WHERE d.owner_id = u.id),
                    (SELECT count(*) FROM deck_uses du JOIN decks d ON d.id = du.deck_id WHERE d.owner_id = u.id AND du.user_id <> u.id),
                    (SELECT count(*) FROM deck_uses du JOIN decks d ON d.id = du.deck_id WHERE du.user_id = u.id AND d.owner_id <> u.id)
                FROM users u
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "learner_milestones");
        }
    }
}
