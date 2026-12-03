using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Erudi.Api.Data.Migrations
{
    /// <summary>
    /// Links the copies made before <see cref="CardSources"/> to the public cards they came from, so
    /// they follow their author like new copies. Nothing recorded the origin, so it is inferred:
    /// a copy's cards were created with the deck (the first at the very same instant, then one
    /// microsecond apart), which never happens to a deck written by hand; its origin is the public
    /// deck of another learner, used by the owner before the copy, that shares the most cards with
    /// it. A copied card follows the public card with the same text, else with the same front or
    /// back (the learner's edit then gives way to the author's text, as it would now). Cards the
    /// learner added later, or rewrote entirely, stay theirs.
    /// </summary>
    public partial class LinkExistingCopies : Migration
    {
        public const string Sql =
            """
            WITH copies AS (
                SELECT d.id, d.owner_id, d.created_at
                FROM decks d
                WHERE EXISTS (SELECT 1 FROM cards c WHERE c.deck_id = d.id AND c.created_at = d.created_at)
            ),
            candidates AS (
                SELECT copy.id AS copy_id,
                       p.deck_id AS source_deck_id,
                       c.id AS card_id,
                       sc.id AS source_id,
                       CASE WHEN sc.front = c.front AND sc.back = c.back THEN 0 ELSE 1 END AS rank
                FROM copies copy
                JOIN deck_uses u ON u.user_id = copy.owner_id AND u.first_used_at <= copy.created_at
                JOIN deck_publications p ON p.deck_id = u.deck_id
                JOIN decks s ON s.id = p.deck_id AND s.owner_id <> copy.owner_id
                JOIN cards c ON c.deck_id = copy.id
                    AND c.source_card_id IS NULL
                    AND c.created_at < copy.created_at + interval '1 second'
                JOIN cards sc ON sc.deck_id = s.id AND (sc.front = c.front OR sc.back = c.back)
            ),
            origins AS (
                SELECT DISTINCT ON (copy_id) copy_id, source_deck_id
                FROM candidates
                GROUP BY copy_id, source_deck_id
                ORDER BY copy_id, count(DISTINCT card_id) DESC, source_deck_id
            ),
            by_card AS (
                SELECT DISTINCT ON (k.card_id) k.copy_id, k.card_id, k.source_id, k.rank
                FROM candidates k
                JOIN origins o ON o.copy_id = k.copy_id AND o.source_deck_id = k.source_deck_id
                ORDER BY k.card_id, k.rank, k.source_id
            ),
            links AS (
                SELECT DISTINCT ON (copy_id, source_id) card_id, source_id
                FROM by_card
                ORDER BY copy_id, source_id, rank, card_id
            )
            UPDATE cards
            SET source_card_id = root.id, front = root.front, back = root.back
            FROM links l
            JOIN cards s ON s.id = l.source_id
            JOIN cards root ON root.id = COALESCE(s.source_card_id, s.id)
            WHERE cards.id = l.card_id;

            -- A copy of a published copy follows the original once that copy is linked too.
            UPDATE cards
            SET source_card_id = root.id, front = root.front, back = root.back
            FROM cards s
            JOIN cards root ON root.id = s.source_card_id
            WHERE cards.source_card_id = s.id;
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(Sql);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The links stay: CardSources' Down drops them with the column.
        }
    }
}
