using Erudi.Api.Decks;
using Erudi.Api.Data;
using Erudi.Api.Decks.Contracts;
using Erudi.Api.Explore.Contracts;
using Microsoft.EntityFrameworkCore;

namespace Erudi.Api.Explore;

public enum SuggestionOutcome
{
    Saved,

    /// <summary>The deck is not published, or the card is not one of its cards.</summary>
    NotFound,

    /// <summary>The author changes their own cards directly.</summary>
    OwnDeck,

    /// <summary>The suggestion is the card's current text.</summary>
    Unchanged,

    LimitReached,
}

/// <summary>
/// Corrections of public cards: any learner suggests one on a card of a published deck, and only
/// the deck's author sees them, accepts or refuses them. Someone else's deck answers as missing.
/// </summary>
public sealed class SuggestionService(ErudiDbContext db, TimeProvider clock)
{
    public async Task<SuggestionOutcome> SuggestAsync(Guid userId, Guid deckId, Guid cardId, CardRequest request, CancellationToken cancellationToken)
    {
        var shown = await db.Cards
            .Where(c => c.Id == cardId && c.DeckId == deckId && c.Deck.Publication != null)
            .Select(c => new { c.Id, c.SourceCardId })
            .SingleOrDefaultAsync(cancellationToken);

        if (shown is null)
        {
            return SuggestionOutcome.NotFound;
        }

        // A published copy shows its source's text: the correction goes to the source's author.
        cardId = shown.SourceCardId ?? shown.Id;
        var card = await db.Cards
            .Where(c => c.Id == cardId)
            .Select(c => new { c.Front, c.Back, c.Deck.OwnerId })
            .SingleAsync(cancellationToken);

        if (card.OwnerId == userId)
        {
            return SuggestionOutcome.OwnDeck;
        }

        var front = request.Front.Trim();
        var back = request.Back.Trim();
        if (front == card.Front && back == card.Back)
        {
            return SuggestionOutcome.Unchanged;
        }

        // Replacing one's own suggestion is always allowed; the limit only stops new ones.
        var pending = await db.CardSuggestions.CountAsync(s => s.AuthorId == userId && s.CardId != cardId, cancellationToken);
        if (pending >= ExploreRules.MaxPendingSuggestionsPerLearner)
        {
            return SuggestionOutcome.LimitReached;
        }

        var now = clock.GetUtcNow();
        var id = Guid.CreateVersion7(now);
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO card_suggestions (id, card_id, author_id, front, back, suggested_at)
            VALUES ({id}, {cardId}, {userId}, {front}, {back}, {now})
            ON CONFLICT (card_id, author_id) DO UPDATE SET
                front = EXCLUDED.front,
                back = EXCLUDED.back,
                suggested_at = EXCLUDED.suggested_at
            """,
            cancellationToken);

        return SuggestionOutcome.Saved;
    }

    /// <returns>The deck's suggestions, oldest first, or <c>null</c> when the deck is not the owner's.</returns>
    public async Task<IReadOnlyList<SuggestionResponse>?> ListAsync(Guid ownerId, Guid deckId, CancellationToken cancellationToken)
    {
        if (!await db.Decks.AnyAsync(d => d.Id == deckId && d.OwnerId == ownerId, cancellationToken))
        {
            return null;
        }

        return await (
            from s in db.CardSuggestions
            where s.Card.DeckId == deckId
            join author in db.Users on s.AuthorId equals author.Id
            orderby s.SuggestedAt, s.Id
            select new SuggestionResponse(s.Id, s.CardId, s.Card.Front, s.Card.Back, s.Front, s.Back, author.Username, s.SuggestedAt))
            .ToListAsync(cancellationToken);
    }

    /// <summary>The card takes the suggested text and keeps its box, as when its owner edits it.</summary>
    /// <returns>The corrected card, or <c>null</c> when the suggestion is not one of the owner's deck.</returns>
    public async Task<CardResponse?> AcceptAsync(Guid ownerId, Guid deckId, Guid suggestionId, CancellationToken cancellationToken)
    {
        var suggestion = await OwnedSuggestion(ownerId, deckId, suggestionId)
            .Include(s => s.Card)
            .SingleOrDefaultAsync(cancellationToken);

        if (suggestion is null)
        {
            return null;
        }

        var card = suggestion.Card;
        card.Front = suggestion.Front;
        card.Back = suggestion.Back;
        db.CardSuggestions.Remove(suggestion);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        var now = clock.GetUtcNow();
        await db.Decks.Where(d => d.Id == deckId).ExecuteUpdateAsync(setters => setters.SetProperty(d => d.UpdatedAt, now), cancellationToken);
        await db.UpdateCopiesAsync(card, now, cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return new CardResponse(card.Id, card.DeckId, card.Front, card.Back, card.Box);
    }

    /// <returns><c>false</c> when the suggestion is not one of the owner's deck.</returns>
    public async Task<bool> RefuseAsync(Guid ownerId, Guid deckId, Guid suggestionId, CancellationToken cancellationToken) =>
        await OwnedSuggestion(ownerId, deckId, suggestionId).ExecuteDeleteAsync(cancellationToken) > 0;

    private IQueryable<CardSuggestion> OwnedSuggestion(Guid ownerId, Guid deckId, Guid suggestionId) =>
        db.CardSuggestions.Where(s => s.Id == suggestionId && s.Card.DeckId == deckId && s.Card.Deck.OwnerId == ownerId);
}
