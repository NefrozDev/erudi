using System.Net.Http.Json;
using Erudi.Api.Data.Migrations;
using Erudi.Api.Decks.Contracts;
using Erudi.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Erudi.Api.Tests.Data;

/// <summary>The migration that links the copies made before copied cards followed their author.</summary>
public sealed class LinkExistingCopiesTests(ErudiApiFactory factory) : IClassFixture<ErudiApiFactory>
{
    private static CancellationToken Cancellation => TestContext.Current.CancellationToken;

    [Fact]
    public async Task LinksTheCopiedCards_GivingThemTheAuthorsText_AndLeavesTheLearnersOwnCards()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var deck = await PublishedDeckAsync(author.Client, ("Belgique", "Bruxelles"), ("France", "Paris"), ("Italie", "Rome"), ("Espagne", "Madrid"));
        var copy = await OldCopyAsync(reader.Client, deck);
        await SetTextAsync(copy, "France", "Paris (capitale)");
        await SetTextAsync(copy, "Italie", "Rome", newFront: "Italia");
        await SetTextAsync(copy, "Espagne", "Madrid", newFront: "Spain", newBack: "Madrid !");
        factory.Clock.Advance(TimeSpan.FromMinutes(5));
        await reader.Client.AddCardAsync(copy, "Belgique", "Bruxelles");

        await RunAsync();

        var cards = await CardsAsync(copy);
        var sources = await CardsAsync(deck);
        Guid SourceOf(string front) => sources.Single(c => c.Front == front).Id;
        Assert.Equal(
            [
                ("Belgique", "Bruxelles", (Guid?)SourceOf("Belgique")),
                ("France", "Paris", SourceOf("France")),
                ("Italie", "Rome", SourceOf("Italie")),
                ("Spain", "Madrid !", null),
                ("Belgique", "Bruxelles", null),
            ],
            cards.Select(c => (c.Front, c.Back, c.SourceCardId)));
    }

    [Fact]
    public async Task LeavesHandWrittenDecks_TheAuthorsOwnCopies_AndCopiesOfUnpublishedDecks()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var deck = await PublishedDeckAsync(author.Client, ("Belgique", "Bruxelles"));
        (await reader.Client.PostAsJsonAsync($"/api/explore/{deck}/results", new { known = 1, total = 1 }, Cancellation)).Dispose();
        factory.Clock.Advance(TimeSpan.FromMinutes(1));
        var handWritten = (await reader.Client.CreateDeckAsync("Mes capitales")).Id;
        factory.Clock.Advance(TimeSpan.FromSeconds(1));
        await reader.Client.AddCardAsync(handWritten, "Belgique", "Bruxelles");
        var ownCopy = await OldCopyAsync(author.Client, deck);

        var unpublished = await PublishedDeckAsync(author.Client, ("Pérou", "Lima"));
        var copyOfUnpublished = await OldCopyAsync(reader.Client, unpublished);
        (await author.Client.DeleteAsync($"/api/decks/{unpublished}/publication", Cancellation)).Dispose();

        await RunAsync();

        foreach (var deckId in new[] { handWritten, ownCopy, copyOfUnpublished })
        {
            Assert.All(await CardsAsync(deckId), card => Assert.Null(card.SourceCardId));
        }
    }

    [Fact]
    public async Task PicksThePublicDeckSharingTheMostCards_AndCanRunAgain()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var small = await PublishedDeckAsync(author.Client, ("Belgique", "Bruxelles"));
        var large = await PublishedDeckAsync(author.Client, ("Belgique", "Bruxelles"), ("France", "Paris"));
        (await reader.Client.PostAsJsonAsync($"/api/explore/{small}/results", new { known = 1, total = 1 }, Cancellation)).Dispose();
        var copy = await OldCopyAsync(reader.Client, large);

        await RunAsync();
        await RunAsync();

        var largeCards = (await CardsAsync(large)).Select(c => (Guid?)c.Id);
        Assert.Equal(largeCards, (await CardsAsync(copy)).Select(c => c.SourceCardId));
    }

    [Fact]
    public async Task LinksACopyOfAPublishedCopy_ToTheOriginal()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var copier = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var deck = await PublishedDeckAsync(author.Client, ("Belgique", "Bruxelles"));
        var copy = await OldCopyAsync(copier.Client, deck);
        await copier.Client.PublishAsync(copy, "Capitales (copie)");
        var secondCopy = await OldCopyAsync(reader.Client, copy);

        await RunAsync();

        var original = Assert.Single(await CardsAsync(deck)).Id;
        Assert.Equal(original, Assert.Single(await CardsAsync(copy)).SourceCardId);
        Assert.Equal(original, Assert.Single(await CardsAsync(secondCopy)).SourceCardId);
    }

    private async Task<Guid> PublishedDeckAsync(HttpClient author, params (string Front, string Back)[] cards)
    {
        var deck = await author.CreateDeckAsync("Capitales");
        factory.Clock.Advance(TimeSpan.FromSeconds(1));
        foreach (var (front, back) in cards)
        {
            await author.AddCardAsync(deck.Id, front, back);
            factory.Clock.Advance(TimeSpan.FromSeconds(1));
        }

        await author.PublishAsync(deck.Id, "Capitales");
        return deck.Id;
    }

    /// <summary>A copy as made before cards kept their source.</summary>
    private async Task<Guid> OldCopyAsync(HttpClient client, Guid deckId)
    {
        using var response = await client.PostAsync($"/api/explore/{deckId}/copies", null, Cancellation);
        response.EnsureSuccessStatusCode();
        var copy = (await response.Content.ReadFromJsonAsync<DeckResponse>(Cancellation))!.Id;
        await factory.QueryAsync(db => db.Cards
            .Where(c => c.DeckId == copy)
            .ExecuteUpdateAsync(setters => setters.SetProperty(c => c.SourceCardId, (Guid?)null), Cancellation));
        factory.Clock.Advance(TimeSpan.FromSeconds(1));
        return copy;
    }

    private Task<int> SetTextAsync(Guid deckId, string front, string back, string? newFront = null, string? newBack = null) =>
        factory.QueryAsync(db => db.Cards
            .Where(c => c.DeckId == deckId && c.Front == front)
            .ExecuteUpdateAsync(setters => setters.SetProperty(c => c.Front, newFront ?? front).SetProperty(c => c.Back, newBack ?? back), Cancellation));

    private Task<int> RunAsync() =>
        factory.QueryAsync(db => db.Database.ExecuteSqlRawAsync(LinkExistingCopies.Sql, Cancellation));

    private Task<List<Api.Decks.Card>> CardsAsync(Guid deckId) =>
        factory.QueryAsync(db => db.Cards.AsNoTracking()
            .Where(c => c.DeckId == deckId)
            .OrderBy(c => c.CreatedAt).ThenBy(c => c.Id)
            .ToListAsync(Cancellation));
}
