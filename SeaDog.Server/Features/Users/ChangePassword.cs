using Microsoft.AspNetCore.RateLimiting;
using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class ChangePassword
{
    // WrappedKey is the private key rewrapped with the new password, so every message stays readable.
    public record Command(string CurrentPassword, string NewPassword, string WrappedKey);

    // Every other session ends (see Login.IsCurrent); this device gets a fresh cookie.
    [Authorize]
    [EnableRateLimiting(Login.RateLimit)]
    [WolverinePost("/api/users/me/password")]
    public static async Task<IResult> Handle(Command cmd, ClaimsPrincipal principal, IDocumentSession session, HttpContext context)
    {
        var user = await session.LoadAsync<User>(principal.UserId());
        if (user is null) return Results.Problem("User not found.", statusCode: 401);
        if (!Password.Verify(cmd.CurrentPassword ?? "", user.PasswordHash)) return Results.Problem("Current password is wrong.", statusCode: 400);
        if (cmd.NewPassword is not { Length: >= 8 }) return Results.Problem("Password must be at least 8 characters.", statusCode: 400);
        if (!Keys.IsValid(cmd.WrappedKey)) return Results.Problem("Encryption key is missing.", statusCode: 400);

        var hash = Password.Hash(cmd.NewPassword);
        user.Apply(new PasswordChanged(hash, cmd.WrappedKey));
        session.Save(user);
        return Login.Renew(user, hash, context);
    }
}
