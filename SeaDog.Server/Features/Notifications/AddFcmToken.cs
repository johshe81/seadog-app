using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Notifications;

public static class AddFcmToken
{
    public record Command(string Token);

    [Authorize]
    [WolverinePost("/api/push/fcm-tokens")]
    public static IResult Handle(Command cmd, ClaimsPrincipal principal, IDocumentSession session)
    {
        if (string.IsNullOrWhiteSpace(cmd.Token) || cmd.Token.Length > 4096) return Results.Problem("Invalid token.", statusCode: 400);

        session.Store(new PushDevice { Id = cmd.Token, UserId = principal.UserId(), Fcm = true, Stamp = principal.FindFirstValue(Login.StampClaim) });
        return Results.NoContent();
    }
}
