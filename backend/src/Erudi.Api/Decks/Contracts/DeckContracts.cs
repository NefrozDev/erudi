using System.ComponentModel.DataAnnotations;

namespace Erudi.Api.Decks.Contracts;

// [Required] also refuses strings made only of spaces; the services store them trimmed.

public sealed class DeckRequest
{
    [Required, StringLength(DeckRules.NameMaxLength)]
    public string Name { get; init; } = "";
}

public sealed class CardRequest
{
    [Required, StringLength(DeckRules.CardSideMaxLength)]
    public string Front { get; init; } = "";

    [Required, StringLength(DeckRules.CardSideMaxLength)]
    public string Back { get; init; } = "";
}

/// <param name="DueCount">Cards the quiz asks today.</param>
/// <param name="Level">The average box, rounded: 0 for an empty deck, otherwise 1 to 5.</param>
/// <param name="Published">Shared in the Explorer.</param>
/// <param name="MasteredCount">Cards in the last boxes (<see cref="Study.LeitnerSchedule.MasteredFromBox"/>).</param>
/// <param name="SuggestionCount">Corrections of its cards suggested by other learners, waiting for the owner.</param>
public sealed record DeckResponse(Guid Id, string Name, int CardCount, int DueCount, int Level, bool Published, int MasteredCount, int SuggestionCount = 0);

public sealed record CardSummaryResponse(Guid Id, string Front, int Box);

public sealed record CardResponse(Guid Id, Guid DeckId, string Front, string Back, int Box);
