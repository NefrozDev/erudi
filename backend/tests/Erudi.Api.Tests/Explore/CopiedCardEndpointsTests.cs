using System.Net;
using System.Net.Http.Json;
using Erudi.Api.Decks.Contracts;
using Erudi.Api.Explore.Contracts;
using Erudi.Api.Study.Contracts;
using Erudi.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Erudi.Api.Tests.Explore;

/// <summary>A copied card follows the author's: only the author changes its text.</summary>
public sealed class CopiedCardEndpointsTests(ErudiApiFactory factory) : IClassFixture<ErudiApiFactory>
{
    private static CancellationToken Cancellation => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Copy_LinksEachCardToTheAuthors_InTheCardAndInTheQuiz()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);

        var copy = await CopyAsync(reader.Client, deck);
        var copied = await SingleCardAsync(reader.Client, copy);

        Assert.Equal(new CardResponse(copied.Id, copy, "Belgique", "Anvers", 1, new CardSourceResponse(deck, card)), copied);
        var quiz = await reader.Client.GetFromJsonAsync<StudyCardResponse[]>($"/api/study/quiz?deckId={copy}", Cancellation);
        Assert.Equal(new CardSourceResponse(deck, card), Assert.Single(quiz!).Source);

        // The author's own card follows nothing.
        Assert.Null((await author.Client.GetFromJsonAsync<CardResponse>($"/api/cards/{card}", Cancellation))!.Source);
    }

    [Fact]
    public async Task Update_RefusesACopiedCard_ButTheLearnerMayDeleteIt_OrEditTheirOwnCards()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, _) = await PublishedCardAsync(author.Client);
        var copy = await CopyAsync(reader.Client, deck);
        var copied = await SingleCardAsync(reader.Client, copy);
        var own = await reader.Client.AddCardAsync(copy, "Pays-Bas", "Amsterdam");
        var updatedAt = await UpdatedAtAsync(copy);
        factory.Clock.Advance(TimeSpan.FromMinutes(1));

        using var refused = await UpdateAsync(reader.Client, copied.Id, "Belgique", "Bruxelles");

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal("Anvers", (await SingleStoredAsync(copied.Id)).Back);
        Assert.Equal(updatedAt, await UpdatedAtAsync(copy));

        using var edited = await UpdateAsync(reader.Client, own.Id, "Pays-Bas", "Amsterdam (capitale)");
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        Assert.Equal(factory.Clock.GetUtcNow(), await UpdatedAtAsync(copy));

        using var deleted = await reader.Client.DeleteAsync($"/api/cards/{copied.Id}", Cancellation);
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        Assert.Equal("Anvers", (await SingleStoredAsync(await AuthorCardAsync(deck))).Back);
    }

    [Fact]
    public async Task AuthorsEdit_ReachesEveryCopy_KeepingTheirBoxes_AndNothingElse()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        using var otherReader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        var other = await author.Client.AddCardAsync(deck, "France", "Paris");
        var copy = await CopyAsync(reader.Client, deck);
        var otherCopy = await CopyAsync(otherReader.Client, deck);
        await factory.QueryAsync(db => db.Cards.Where(c => c.DeckId == copy).ExecuteUpdateAsync(s => s.SetProperty(c => c.Box, 3), Cancellation));
        factory.Clock.Advance(TimeSpan.FromMinutes(1));

        using var response = await UpdateAsync(author.Client, card, "Belgique", "Bruxelles");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        foreach (var deckId in new[] { copy, otherCopy })
        {
            var cards = await factory.QueryAsync(db => db.Cards.AsNoTracking().Where(c => c.DeckId == deckId).ToListAsync(Cancellation));
            Assert.Equal("Bruxelles", cards.Single(c => c.SourceCardId == card).Back);
            Assert.Equal("Paris", cards.Single(c => c.SourceCardId == other.Id).Back);
            Assert.Equal(factory.Clock.GetUtcNow(), await UpdatedAtAsync(deckId));
        }

        Assert.All(await factory.QueryAsync(db => db.Cards.AsNoTracking().Where(c => c.DeckId == copy).ToListAsync(Cancellation)), c => Assert.Equal(3, c.Box));
    }

    [Fact]
    public async Task AcceptedSuggestion_ReachesTheCopies()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        var copy = await CopyAsync(reader.Client, deck);
        (await SuggestAsync(reader.Client, deck, card, "Belgique", "Bruxelles")).Dispose();
        var suggestion = Assert.Single(await author.Client.GetFromJsonAsync<SuggestionResponse[]>($"/api/decks/{deck}/suggestions", Cancellation) ?? []);

        using var accepted = await author.Client.PostAsync($"/api/decks/{deck}/suggestions/{suggestion.Id}/accept", null, Cancellation);

        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        Assert.Equal("Bruxelles", (await SingleCardAsync(reader.Client, copy)).Back);
    }

    [Fact]
    public async Task Unpublishing_FreesTheCopies_WhichNoLongerFollowTheAuthor()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        var copy = await CopyAsync(reader.Client, deck);

        using var unpublished = await author.Client.DeleteAsync($"/api/decks/{deck}/publication", Cancellation);
        (await UpdateAsync(author.Client, card, "Belgique", "Brussel")).Dispose();

        Assert.Equal(HttpStatusCode.NoContent, unpublished.StatusCode);
        var copied = await SingleCardAsync(reader.Client, copy);
        Assert.Equal(("Anvers", (CardSourceResponse?)null), (copied.Back, copied.Source));
        using var edited = await UpdateAsync(reader.Client, copied.Id, "Belgique", "Bruxelles");
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        Assert.Equal("Brussel", (await author.Client.GetFromJsonAsync<CardResponse>($"/api/cards/{card}", Cancellation))!.Back);
    }

    [Fact]
    public async Task DeletingTheAuthorsCard_FreesItsCopies()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        var copy = await CopyAsync(reader.Client, deck);

        (await author.Client.DeleteAsync($"/api/cards/{card}", Cancellation)).Dispose();

        var copied = await SingleCardAsync(reader.Client, copy);
        Assert.Null(copied.Source);
        using var edited = await UpdateAsync(reader.Client, copied.Id, "Belgique", "Bruxelles");
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
    }

    [Fact]
    public async Task ACopyOfAPublishedCopy_FollowsTheOriginal_AndItsCorrectionsGoToTheOriginalAuthor()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var copier = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        var copy = await CopyAsync(copier.Client, deck);
        await copier.Client.PublishAsync(copy, "Capitales (copie)");
        var copiedCard = await SingleCardAsync(copier.Client, copy);

        var secondCopy = await CopyAsync(reader.Client, copy);
        using var suggested = await SuggestAsync(reader.Client, copy, copiedCard.Id, "Belgique", "Bruxelles");

        Assert.Equal(new CardSourceResponse(deck, card), (await SingleCardAsync(reader.Client, secondCopy)).Source);
        Assert.Equal(HttpStatusCode.NoContent, suggested.StatusCode);
        Assert.Single(await author.Client.GetFromJsonAsync<SuggestionResponse[]>($"/api/decks/{deck}/suggestions", Cancellation) ?? []);
        Assert.Empty(await copier.Client.GetFromJsonAsync<SuggestionResponse[]>($"/api/decks/{copy}/suggestions", Cancellation) ?? []);
    }

    /// <summary>A published deck with one card, "Belgique" → "Anvers", wrong on purpose.</summary>
    private static async Task<(Guid Deck, Guid Card)> PublishedCardAsync(HttpClient author)
    {
        var deck = await author.CreateDeckAsync("Capitales");
        var card = await author.AddCardAsync(deck.Id, "Belgique", "Anvers");
        await author.PublishAsync(deck.Id, "Capitales");
        return (deck.Id, card.Id);
    }

    private static async Task<Guid> CopyAsync(HttpClient client, Guid deckId)
    {
        using var response = await client.PostAsync($"/api/explore/{deckId}/copies", null, Cancellation);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<DeckResponse>(Cancellation))!.Id;
    }

    private static async Task<CardResponse> SingleCardAsync(HttpClient client, Guid deckId)
    {
        var summary = Assert.Single(await client.GetFromJsonAsync<CardSummaryResponse[]>($"/api/decks/{deckId}/cards", Cancellation) ?? []);
        return (await client.GetFromJsonAsync<CardResponse>($"/api/cards/{summary.Id}", Cancellation))!;
    }

    private static Task<HttpResponseMessage> UpdateAsync(HttpClient client, Guid cardId, string front, string back) =>
        client.PutAsJsonAsync($"/api/cards/{cardId}", new CardRequest { Front = front, Back = back }, Cancellation);

    private static Task<HttpResponseMessage> SuggestAsync(HttpClient client, Guid deckId, Guid cardId, string front, string back) =>
        client.PostAsJsonAsync($"/api/explore/{deckId}/cards/{cardId}/suggestions", new CardRequest { Front = front, Back = back }, Cancellation);

    private Task<Guid> AuthorCardAsync(Guid deckId) =>
        factory.QueryAsync(db => db.Cards.Where(c => c.DeckId == deckId).Select(c => c.Id).SingleAsync(Cancellation));

    private Task<Api.Decks.Card> SingleStoredAsync(Guid cardId) =>
        factory.QueryAsync(db => db.Cards.AsNoTracking().SingleAsync(c => c.Id == cardId, Cancellation));

    private Task<DateTimeOffset> UpdatedAtAsync(Guid deckId) =>
        factory.QueryAsync(db => db.Decks.Where(d => d.Id == deckId).Select(d => d.UpdatedAt).SingleAsync(Cancellation));
}
