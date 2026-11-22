using System.Security.Claims;

namespace Erudi.Api.Auth.Contracts;

public sealed record AuthUserResponse(Guid Id, string Username, string Email)
{
    /// <summary>Reads the claims set by <see cref="SessionAuthenticationHandler"/>.</summary>
    public static AuthUserResponse From(ClaimsPrincipal principal) => new(
        principal.GetUserId(),
        principal.FindFirstValue(ClaimTypes.Name) ?? "",
        principal.FindFirstValue(ClaimTypes.Email) ?? "");
}

/// <summary>Where to send the browser next: the identity service, to sign out everywhere.</summary>
public sealed record SignOutResponse(string RedirectTo);
