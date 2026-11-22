using Erudi.Api.Data;
using Erudi.Api.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Erudi.Api.Study;

/// <summary>
/// What a learner has done, counted as it happens and never decremented: badges read these, and a
/// badge once earned must stay even after the deck, card or publication behind it is deleted.
/// </summary>
public sealed class LearnerMilestones
{
    public Guid UserId { get; init; }

    /// <summary>Decks the learner created themselves; copies from the Explorer do not count.</summary>
    public int DecksCreated { get; init; }

    public int CardsWritten { get; init; }

    /// <summary>First publications of a deck; editing a publication does not count.</summary>
    public int DecksPublished { get; init; }

    /// <summary>Other learners who first tested or copied one of the learner's public decks.</summary>
    public int LearnersReached { get; init; }

    /// <summary>Other authors' public decks the learner tested or copied, each counted once.</summary>
    public int PublicDecksUsed { get; init; }
}

/// <summary>How much to add to each of a learner's milestones.</summary>
public readonly record struct MilestoneIncrements(
    int DecksCreated = 0,
    int CardsWritten = 0,
    int DecksPublished = 0,
    int LearnersReached = 0,
    int PublicDecksUsed = 0);

internal sealed class LearnerMilestonesConfiguration : IEntityTypeConfiguration<LearnerMilestones>
{
    public void Configure(EntityTypeBuilder<LearnerMilestones> builder)
    {
        builder.HasKey(m => m.UserId);
        builder.HasOne<User>().WithOne().HasForeignKey<LearnerMilestones>(m => m.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal static class LearnerMilestonesExtensions
{
    /// <summary>
    /// Adds to the learner's counters in one upsert, so two simultaneous requests both count.
    /// Keep the column names in step with <see cref="LearnerMilestones"/>.
    /// </summary>
    public static Task AddMilestonesAsync(this ErudiDbContext db, Guid userId, MilestoneIncrements add, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO learner_milestones (user_id, decks_created, cards_written, decks_published, learners_reached, public_decks_used)
            VALUES ({userId}, {add.DecksCreated}, {add.CardsWritten}, {add.DecksPublished}, {add.LearnersReached}, {add.PublicDecksUsed})
            ON CONFLICT (user_id) DO UPDATE SET
                decks_created = learner_milestones.decks_created + EXCLUDED.decks_created,
                cards_written = learner_milestones.cards_written + EXCLUDED.cards_written,
                decks_published = learner_milestones.decks_published + EXCLUDED.decks_published,
                learners_reached = learner_milestones.learners_reached + EXCLUDED.learners_reached,
                public_decks_used = learner_milestones.public_decks_used + EXCLUDED.public_decks_used
            """,
            cancellationToken);
}
