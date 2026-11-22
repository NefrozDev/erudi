using System.Net.Http.Json;
using Erudi.Api.Study;
using Erudi.Api.Study.Contracts;
using Erudi.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Erudi.Api.Tests.Study;

/// <summary>The figures behind the badges, read from <c>/api/study/stats</c>: none of them may ever go down.</summary>
public sealed class MilestonesTests(ErudiApiFactory factory) : IClassFixture<ErudiApiFactory>
{
    private static CancellationToken Cancellation => TestContext.Current.CancellationToken;

    [Fact]
    public async Task ANewLearner_HasNoMilestones()
    {
        using var learner = await factory.SignInNewLearnerAsync();

        var milestones = await MilestonesAsync(learner.Client);

        Assert.Equal(new MilestonesResponse(0, 0, 0, 0, 0, 0, 0, 0, 0), milestones);
        Assert.False(await factory.QueryAsync(db => db.LearnerMilestones.AnyAsync(m => m.UserId == learner.Id, Cancellation)));
    }

    [Fact]
    public async Task DecksAndCardsCreated_StayCounted_AfterTheyAreDeleted()
    {
        using var learner = await factory.SignInNewLearnerAsync();
        using var stranger = await factory.SignInNewLearnerAsync();
        var deck = await learner.Client.CreateDeckAsync();
        var other = await learner.Client.CreateDeckAsync("Histoire");
        var card = await learner.Client.AddCardAsync(deck.Id);
        await learner.Client.AddCardAsync(deck.Id, "a deadline");
        await learner.Client.AddCardAsync(other.Id, "1830");
        await stranger.Client.CreateDeckAsync();

        (await learner.Client.DeleteAsync($"/api/cards/{card.Id}", Cancellation)).EnsureSuccessStatusCode().Dispose();
        (await learner.Client.DeleteAsync($"/api/decks/{other.Id}", Cancellation)).EnsureSuccessStatusCode().Dispose();
        var milestones = await MilestonesAsync(learner.Client);

        Assert.Equal((2, 3), (milestones.DecksCreated, milestones.CardsWritten));
        Assert.Equal(1, await factory.QueryAsync(db => db.Decks.CountAsync(d => d.OwnerId == learner.Id, Cancellation)));
    }

    [Fact]
    public async Task APublication_CountsOnce_EvenWhenEditedOrWithdrawn()
    {
        using var author = await factory.SignInNewLearnerAsync();
        var deck = await author.Client.CreateDeckAsync();
        await author.Client.AddCardAsync(deck.Id);

        await author.Client.PublishAsync(deck.Id);
        var edited = await author.Client.PublishAsync(deck.Id, title: "Panneaux");
        (await author.Client.DeleteAsync($"/api/decks/{deck.Id}/publication", Cancellation)).EnsureSuccessStatusCode().Dispose();

        Assert.Equal("Panneaux", edited.Title);
        Assert.Equal(1, (await MilestonesAsync(author.Client)).DecksPublished);
    }

    [Fact]
    public async Task TestsAndCopies_CountEachLearnerOncePerDeck_ForThemAndTheAuthor_ButNotTheAuthorThemself()
    {
        using var author = await factory.SignInNewLearnerAsync();
        using var reader = await factory.SignInNewLearnerAsync();
        using var otherReader = await factory.SignInNewLearnerAsync();
        var first = await PublishedDeckAsync(author.Client, "Capitales");
        var second = await PublishedDeckAsync(author.Client, "Fleuves");

        await RecordAsync(reader.Client, first);
        await RecordAsync(reader.Client, first);
        await CopyAsync(reader.Client, first);
        await CopyAsync(reader.Client, second);
        await RecordAsync(otherReader.Client, first);
        await RecordAsync(author.Client, first);
        await CopyAsync(author.Client, second);
        // The counts stay when the deck goes, along with its uses.
        (await author.Client.DeleteAsync($"/api/decks/{second}", Cancellation)).EnsureSuccessStatusCode().Dispose();

        var forAuthor = await MilestonesAsync(author.Client);
        var forReader = await MilestonesAsync(reader.Client);

        Assert.Equal((3, 0), (forAuthor.LearnersReached, forAuthor.PublicDecksUsed));
        Assert.Equal((0, 2), (forReader.LearnersReached, forReader.PublicDecksUsed));
        Assert.Equal(1, (await MilestonesAsync(otherReader.Client)).PublicDecksUsed);
        // A copy is not a deck the learner created, and its cards are not written by them.
        Assert.Equal((0, 0), (forReader.DecksCreated, forReader.CardsWritten));
    }

    [Fact]
    public async Task ReachedLastBox_CountsEachClimbIntoIt_EvenOfADeletedCard()
    {
        using var learner = await factory.SignInNewLearnerAsync();
        using var stranger = await factory.SignInNewLearnerAsync();
        var start = factory.Clock.GetUtcNow().AddDays(-2);
        await AddReviewsAsync(learner.Id, [
            (start, true, 4, 5),
            (start.AddMinutes(1), true, 5, 5),
            (start.AddMinutes(2), false, 5, 1),
            (start.AddMinutes(3), true, 4, 5),
            (start.AddMinutes(4), true, 3, 4),
        ]);
        await AddReviewsAsync(stranger.Id, [(start, true, 4, 5)]);

        Assert.Equal(2, (await MilestonesAsync(learner.Client)).ReachedLastBox);
    }

    [Fact]
    public async Task BestKnownRun_IsTheLongestRunOfKnownAnswers_InTheOrderTheyWereGiven()
    {
        using var learner = await factory.SignInNewLearnerAsync();
        var start = factory.Clock.GetUtcNow().AddDays(-3);
        // Added out of order: the run is read by answer time, not by insertion.
        var knew = new[] { true, true, false, true, true, true, true, false, true, true };
        await AddReviewsAsync(learner.Id, [.. knew.Select((known, i) => (start.AddMinutes(i), known, 1, 1)).Reverse()]);

        Assert.Equal(4, (await MilestonesAsync(learner.Client)).BestKnownRun);
    }

    [Fact]
    public async Task BestKnownRun_WithOnlyMisses_IsZero()
    {
        using var learner = await factory.SignInNewLearnerAsync();
        await AddReviewsAsync(learner.Id, [(factory.Clock.GetUtcNow().AddHours(-1), false, 1, 1)]);

        Assert.Equal(0, (await MilestonesAsync(learner.Client)).BestKnownRun);
    }

    [Fact]
    public async Task EarlyAndLateAnswers_FollowTheLearnersTimeZone()
    {
        using var learner = await factory.SignInNewLearnerAsync();
        var day = new DateTimeOffset(2026, 11, 2, 0, 0, 0, TimeSpan.Zero);
        await AddReviewsAsync(learner.Id, [
            // Brussels (UTC+1): 6:30, 23:30, 3:59, 4:00 and 13:00. Tokyo (UTC+9): 14:30, 7:30, 11:59, 12:00 and 21:00.
            (day.AddHours(5.5), true, 1, 2),
            (day.AddHours(22.5), true, 1, 2),
            (day.AddHours(2).AddMinutes(59), true, 1, 2),
            (day.AddHours(3), true, 1, 2),
            (day.AddHours(12), true, 1, 2),
            // Brussels 21:30, Tokyo 5:30.
            (day.AddHours(20.5), true, 1, 2),
        ]);

        var inBrussels = await MilestonesAsync(learner.Client);
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/study/stats");
        request.Headers.Add(StudyCalendar.TimeZoneHeader, "Asia/Tokyo");
        using var response = await learner.Client.SendAsync(request, Cancellation);
        var inTokyo = (await response.Content.ReadFromJsonAsync<StudyStatsResponse>(Cancellation))!.Milestones;

        Assert.Equal((1, 2), (inBrussels.EarlyAnswers, inBrussels.LateAnswers));
        Assert.Equal((1, 0), (inTokyo.EarlyAnswers, inTokyo.LateAnswers));
    }

    [Fact]
    public async Task DeletingTheAccount_DeletesItsMilestones()
    {
        using var learner = await factory.SignInNewLearnerAsync();
        await learner.Client.CreateDeckAsync();

        await factory.QueryAsync(db => db.Users.Where(u => u.Id == learner.Id).ExecuteDeleteAsync(Cancellation));

        Assert.False(await factory.QueryAsync(db => db.LearnerMilestones.AnyAsync(m => m.UserId == learner.Id, Cancellation)));
    }

    private static async Task<MilestonesResponse> MilestonesAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<StudyStatsResponse>("/api/study/stats", Cancellation))!.Milestones;

    private static async Task<Guid> PublishedDeckAsync(HttpClient client, string name)
    {
        var deck = await client.CreateDeckAsync(name);
        await client.AddCardAsync(deck.Id);
        await client.PublishAsync(deck.Id, title: name);
        return deck.Id;
    }

    private static async Task RecordAsync(HttpClient client, Guid deckId)
    {
        using var response = await client.PostAsJsonAsync($"/api/explore/{deckId}/results", new { known = 1, total = 1 }, Cancellation);
        response.EnsureSuccessStatusCode();
    }

    private static async Task CopyAsync(HttpClient client, Guid deckId)
    {
        using var response = await client.PostAsync($"/api/explore/{deckId}/copies", null, Cancellation);
        response.EnsureSuccessStatusCode();
    }

    private Task<int> AddReviewsAsync(Guid userId, IEnumerable<(DateTimeOffset At, bool Knew, int FromBox, int ToBox)> answers) =>
        factory.QueryAsync(db =>
        {
            db.CardReviews.AddRange(answers.Select(a => new CardReview
            {
                Id = Guid.CreateVersion7(),
                UserId = userId,
                StudyDay = DateOnly.FromDateTime(a.At.UtcDateTime),
                Knew = a.Knew,
                FromBox = a.FromBox,
                ToBox = a.ToBox,
                ReviewedAt = a.At,
            }));
            return db.SaveChangesAsync(Cancellation);
        });
}
