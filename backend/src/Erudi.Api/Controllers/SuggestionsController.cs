using Erudi.Api.Auth;
using Erudi.Api.Decks.Contracts;
using Erudi.Api.Explore;
using Erudi.Api.Explore.Contracts;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Erudi.Api.Controllers;

/// <summary>
/// The corrections suggested on the author's own public deck. Learners suggest them through
/// <see cref="ExploreController"/>. Someone else's deck answers 404.
/// </summary>
[ApiController]
[Authorize]
[Route("api/decks/{deckId:guid}/suggestions")]
public sealed class SuggestionsController(SuggestionService suggestions) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<IReadOnlyList<SuggestionResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<IReadOnlyList<SuggestionResponse>>> List(Guid deckId, CancellationToken cancellationToken) =>
        await suggestions.ListAsync(User.GetUserId(), deckId, cancellationToken) is { } list ? Ok(list) : NotFound();

    [HttpPost("{suggestionId:guid}/accept")]
    [ProducesResponseType<CardResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CardResponse>> Accept(Guid deckId, Guid suggestionId, CancellationToken cancellationToken) =>
        await suggestions.AcceptAsync(User.GetUserId(), deckId, suggestionId, cancellationToken) is { } card ? card : NotFound();

    [HttpDelete("{suggestionId:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Refuse(Guid deckId, Guid suggestionId, CancellationToken cancellationToken) =>
        await suggestions.RefuseAsync(User.GetUserId(), deckId, suggestionId, cancellationToken) ? NoContent() : NotFound();
}
