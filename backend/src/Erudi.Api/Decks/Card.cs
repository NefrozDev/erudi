using Erudi.Api.Study;

namespace Erudi.Api.Decks;

public sealed class Card
{
    public Guid Id { get; init; }

    public Guid DeckId { get; init; }

    public Deck Deck { get; init; } = null!;

    /// <summary>The question or word, shown first.</summary>
    public string Front { get; set; } = "";

    /// <summary>The answer, shown once the card is turned over.</summary>
    public string Back { get; set; } = "";

    public int Box { get; set; } = LeitnerSchedule.FirstBox;

    /// <summary>The learner's day from which the quiz asks the card again (see <see cref="StudyCalendar"/>).</summary>
    public DateOnly DueOn { get; set; }

    public DateTimeOffset CreatedAt { get; init; }

    /// <summary>
    /// The public card this one was copied from. While set, the author's text wins: the learner
    /// suggests corrections instead of editing, and the author's changes reach the copy. It is
    /// cleared when the source card is deleted or its deck leaves the Explorer.
    /// </summary>
    public Guid? SourceCardId { get; set; }

    public Card? SourceCard { get; init; }
}
