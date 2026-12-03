using Erudi.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Erudi.Api.Decks;

public static class CardCopies
{
    /// <summary>
    /// Gives the copies of a public card its new text. Their boxes stay, and their decks are dated
    /// as changed, since a copy can itself be published.
    /// </summary>
    public static async Task UpdateCopiesAsync(this ErudiDbContext db, Card source, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var copied = await db.Cards
            .Where(c => c.SourceCardId == source.Id)
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(c => c.Front, source.Front).SetProperty(c => c.Back, source.Back),
                cancellationToken);
        if (copied > 0)
        {
            await db.Decks
                .Where(d => d.Cards.Any(c => c.SourceCardId == source.Id))
                .ExecuteUpdateAsync(setters => setters.SetProperty(d => d.UpdatedAt, now), cancellationToken);
        }
    }
}
