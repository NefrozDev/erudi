using Erudi.Api.Decks;

namespace Erudi.Api.Explore;

/// <summary>
/// A learner's correction of a card of someone else's public deck, waiting for the author, who
/// accepts it in one click (the card takes its text) or refuses it. Either way it is deleted.
/// One per learner and card: suggesting again replaces it.
/// </summary>
public sealed class CardSuggestion
{
    public Guid Id { get; init; }

    public Guid CardId { get; init; }

    public Card Card { get; init; } = null!;

    public Guid AuthorId { get; init; }

    public string Front { get; set; } = "";

    public string Back { get; set; } = "";

    public DateTimeOffset SuggestedAt { get; set; }
}
