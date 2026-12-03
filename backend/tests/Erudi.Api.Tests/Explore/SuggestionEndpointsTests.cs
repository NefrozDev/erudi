using System.Net;
using System.Net.Http.Json;
using System.Text;
using Erudi.Api.Decks.Contracts;
using Erudi.Api.Explore;
using Erudi.Api.Explore.Contracts;
using Erudi.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Erudi.Api.Tests.Explore;

public sealed class SuggestionEndpointsTests(ErudiApiFactory factory) : IClassFixture<ErudiApiFactory>
{
    private static CancellationToken Cancellation => TestContext.Current.CancellationToken;

    public static TheoryData<string, string> InvalidSuggestions => new()
    {
        { "front", """{"back":"capitale"}""" },
        { "back", """{"front":"Belgique","back":"   "}""" },
        { "front", $$"""{"front":"{{new string('a', 1001)}}","back":"b"}""" },
    };

    [Fact]
    public async Task Suggest_IsShownToTheAuthorOnly_NextToTheCardAsItIs_AndCountedOnTheDeck()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);

        using var response = await SuggestAsync(reader.Client, deck, card, "  Belgique  ", "  Bruxelles ");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var readerName = await UsernameAsync(reader.Id);
        var suggestion = Assert.Single(await ListAsync(author.Client, deck));
        Assert.Equal(
            new SuggestionResponse(suggestion.Id, card, "Belgique", "Anvers", "Belgique", "Bruxelles", readerName, factory.Clock.GetUtcNow()),
            suggestion);
        var authorsDeck = await author.Client.GetFromJsonAsync<DeckResponse>($"/api/decks/{deck}", Cancellation);
        Assert.Equal(1, authorsDeck!.SuggestionCount);

        using var readerList = await reader.Client.GetAsync($"/api/decks/{deck}/suggestions", Cancellation);
        Assert.Equal(HttpStatusCode.NotFound, readerList.StatusCode);
    }

    [Fact]
    public async Task Suggest_Again_ReplacesTheLearnersSuggestion_NextToOthers()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        using var otherReader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);

        (await SuggestAsync(reader.Client, deck, card, "Belgique", "Brussel")).Dispose();
        factory.Clock.Advance(TimeSpan.FromMinutes(1));
        (await SuggestAsync(otherReader.Client, deck, card, "Belgique", "Bruxelles !")).Dispose();
        factory.Clock.Advance(TimeSpan.FromMinutes(1));
        (await SuggestAsync(reader.Client, deck, card, "Belgique", "Bruxelles")).Dispose();

        var suggestions = await ListAsync(author.Client, deck);
        Assert.Equal(
            [(await UsernameAsync(otherReader.Id), "Bruxelles !"), (await UsernameAsync(reader.Id), "Bruxelles")],
            suggestions.Select(s => (s.Author, s.Back)));
    }

    [Fact]
    public async Task Suggest_AnswersNotFound_ForAnUnpublishedDeck_OrACardOfAnotherDeck()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        var draft = await author.Client.CreateDeckAsync("Brouillon");
        var draftCard = await author.Client.AddCardAsync(draft.Id);

        foreach (var (deckId, cardId) in new[] { (draft.Id, draftCard.Id), (deck, draftCard.Id), (draft.Id, card), (deck, Guid.NewGuid()) })
        {
            using var response = await SuggestAsync(reader.Client, deckId, cardId, "Belgique", "Bruxelles");
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }

        Assert.Empty(await StoredAsync(reader.Id));
    }

    [Fact]
    public async Task Suggest_RefusesTheAuthor_AndATextThatChangesNothing()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);

        using var own = await SuggestAsync(author.Client, deck, card, "Belgique", "Bruxelles");
        using var unchanged = await SuggestAsync(reader.Client, deck, card, " Belgique ", "Anvers");

        Assert.Equal(HttpStatusCode.Conflict, own.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, unchanged.StatusCode);
        Assert.Equal(["front"], (await unchanged.Content.ReadFromJsonAsync<ValidationProblemDetails>(Cancellation))!.Errors.Keys);
        Assert.Empty(await StoredAsync(author.Id));
        Assert.Empty(await StoredAsync(reader.Id));
    }

    [Theory]
    [MemberData(nameof(InvalidSuggestions))]
    public async Task Suggest_RejectsAMissingOrTooLongSide(string invalidField, string body)
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);

        using var response = await reader.Client.PostAsync(
            $"/api/explore/{deck}/cards/{card}/suggestions",
            new StringContent(body, Encoding.UTF8, "application/json"),
            Cancellation);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal([invalidField], (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(Cancellation))!.Errors.Keys);
        Assert.Empty(await StoredAsync(reader.Id));
    }

    [Fact]
    public async Task Suggest_RefusesANewSuggestionBeyondTheLimit_ButStillReplacesOne()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        var other = await author.Client.AddCardAsync(deck, "Irlande", "Cork");
        (await SuggestAsync(reader.Client, deck, card, "Belgique", "Bruxelles")).Dispose();
        await factory.QueryAsync(async db =>
        {
            // The reader's other pending suggestions, each on a card of its own.
            for (var i = 1; i < ExploreRules.MaxPendingSuggestionsPerLearner; i++)
            {
                var cardId = Guid.NewGuid();
                db.Cards.Add(new Erudi.Api.Decks.Card { Id = cardId, DeckId = deck, Front = $"f{i}", Back = $"b{i}", DueOn = factory.Today() });
                db.CardSuggestions.Add(new CardSuggestion { Id = Guid.NewGuid(), CardId = cardId, AuthorId = reader.Id, Front = "x", Back = "y" });
            }

            return await db.SaveChangesAsync(Cancellation);
        });

        using var refused = await SuggestAsync(reader.Client, deck, other.Id, "Irlande", "Dublin");
        using var replaced = await SuggestAsync(reader.Client, deck, card, "Belgique", "Bruxelles-Capitale");

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, replaced.StatusCode);
        var stored = await StoredAsync(reader.Id);
        Assert.Equal(ExploreRules.MaxPendingSuggestionsPerLearner, stored.Count);
        Assert.DoesNotContain(stored, s => s.CardId == other.Id);
        Assert.Equal("Bruxelles-Capitale", stored.Single(s => s.CardId == card).Back);
    }

    [Fact]
    public async Task Accept_GivesTheCardTheSuggestedText_KeepsItsBox_AndDatesTheDeck()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        using var otherReader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        await factory.QueryAsync(db => db.Cards.Where(c => c.Id == card).ExecuteUpdateAsync(s => s.SetProperty(c => c.Box, 3), Cancellation));
        (await SuggestAsync(reader.Client, deck, card, "Belgique", "Bruxelles")).Dispose();
        (await SuggestAsync(otherReader.Client, deck, card, "Belgique ?", "Bruxelles")).Dispose();
        var accepted = (await ListAsync(author.Client, deck)).Single(s => s.Front == "Belgique");
        factory.Clock.Advance(TimeSpan.FromDays(2));

        using var response = await author.Client.PostAsync($"/api/decks/{deck}/suggestions/{accepted.Id}/accept", null, Cancellation);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            new CardResponse(card, deck, "Belgique", "Bruxelles", 3),
            await response.Content.ReadFromJsonAsync<CardResponse>(Cancellation));
        var left = Assert.Single(await ListAsync(author.Client, deck));
        Assert.Equal(("Belgique ?", "Belgique", "Bruxelles"), (left.Front, left.CurrentFront, left.CurrentBack));
        Assert.Equal(
            factory.Clock.GetUtcNow(),
            await factory.QueryAsync(db => db.Decks.Where(d => d.Id == deck).Select(d => d.UpdatedAt).SingleAsync(Cancellation)));
    }

    [Fact]
    public async Task Refuse_DeletesOnlyThatSuggestion_AndLeavesTheCard()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        using var otherReader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        (await SuggestAsync(reader.Client, deck, card, "Belgique", "Bruxelles")).Dispose();
        (await SuggestAsync(otherReader.Client, deck, card, "Belgique", "Gand")).Dispose();
        var refused = (await ListAsync(author.Client, deck)).Single(s => s.Back == "Gand");

        using var response = await author.Client.DeleteAsync($"/api/decks/{deck}/suggestions/{refused.Id}", Cancellation);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(["Bruxelles"], (await ListAsync(author.Client, deck)).Select(s => s.Back));
        Assert.Equal("Anvers", await factory.QueryAsync(db => db.Cards.Where(c => c.Id == card).Select(c => c.Back).SingleAsync(Cancellation)));
    }

    [Fact]
    public async Task AcceptAndRefuse_AnswerNotFound_OutsideTheOwnersDeck()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        var otherDeck = await author.Client.CreateDeckAsync("Autre");
        (await SuggestAsync(reader.Client, deck, card, "Belgique", "Bruxelles")).Dispose();
        var suggestion = Assert.Single(await ListAsync(author.Client, deck));

        var attempts = new[]
        {
            (reader.Client, HttpMethod.Post, $"/api/decks/{deck}/suggestions/{suggestion.Id}/accept"),
            (reader.Client, HttpMethod.Delete, $"/api/decks/{deck}/suggestions/{suggestion.Id}"),
            (author.Client, HttpMethod.Post, $"/api/decks/{otherDeck.Id}/suggestions/{suggestion.Id}/accept"),
            (author.Client, HttpMethod.Delete, $"/api/decks/{otherDeck.Id}/suggestions/{suggestion.Id}"),
            (author.Client, HttpMethod.Post, $"/api/decks/{deck}/suggestions/{Guid.NewGuid()}/accept"),
        };
        foreach (var (client, method, url) in attempts)
        {
            using var request = new HttpRequestMessage(method, url);
            using var response = await client.SendAsync(request, Cancellation);
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }

        Assert.Single(await StoredAsync(reader.Id));
        Assert.Equal("Anvers", await factory.QueryAsync(db => db.Cards.Where(c => c.Id == card).Select(c => c.Back).SingleAsync(Cancellation)));
    }

    [Fact]
    public async Task DeletingTheCard_DeletesItsSuggestions()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        var (deck, card) = await PublishedCardAsync(author.Client);
        (await SuggestAsync(reader.Client, deck, card, "Belgique", "Bruxelles")).Dispose();

        using var response = await author.Client.DeleteAsync($"/api/cards/{card}", Cancellation);

        response.EnsureSuccessStatusCode();
        Assert.Empty(await StoredAsync(reader.Id));
    }

    [Theory]
    [InlineData("POST", "/api/explore/0198f0d6-0000-7000-8000-000000000000/cards/0198f0d6-0000-7000-8000-000000000001/suggestions")]
    [InlineData("GET", "/api/decks/0198f0d6-0000-7000-8000-000000000000/suggestions")]
    [InlineData("POST", "/api/decks/0198f0d6-0000-7000-8000-000000000000/suggestions/0198f0d6-0000-7000-8000-000000000001/accept")]
    [InlineData("DELETE", "/api/decks/0198f0d6-0000-7000-8000-000000000000/suggestions/0198f0d6-0000-7000-8000-000000000001")]
    public async Task Endpoints_RequireASession(string method, string url)
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(new HttpMethod(method), url)
        {
            Content = method == "POST" ? JsonContent.Create(new CardRequest { Front = "a", Back = "b" }) : null,
        };

        using var response = await client.SendAsync(request, Cancellation);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    /// <summary>A published deck with one card, "Belgique" → "Anvers", wrong on purpose.</summary>
    private static async Task<(Guid Deck, Guid Card)> PublishedCardAsync(HttpClient author)
    {
        var deck = await author.CreateDeckAsync("Capitales");
        var card = await author.AddCardAsync(deck.Id, "Belgique", "Anvers");
        await author.PublishAsync(deck.Id, "Capitales");
        return (deck.Id, card.Id);
    }

    private static Task<HttpResponseMessage> SuggestAsync(HttpClient client, Guid deckId, Guid cardId, string front, string back) =>
        client.PostAsJsonAsync($"/api/explore/{deckId}/cards/{cardId}/suggestions", new CardRequest { Front = front, Back = back }, Cancellation);

    private static async Task<SuggestionResponse[]> ListAsync(HttpClient client, Guid deckId) =>
        await client.GetFromJsonAsync<SuggestionResponse[]>($"/api/decks/{deckId}/suggestions", Cancellation) ?? [];

    private Task<List<CardSuggestion>> StoredAsync(Guid authorId) =>
        factory.QueryAsync(db => db.CardSuggestions.AsNoTracking().Where(s => s.AuthorId == authorId).ToListAsync(Cancellation));

    private Task<string> UsernameAsync(Guid userId) =>
        factory.QueryAsync(db => db.Users.Where(u => u.Id == userId).Select(u => u.Username).SingleAsync(Cancellation));
}
