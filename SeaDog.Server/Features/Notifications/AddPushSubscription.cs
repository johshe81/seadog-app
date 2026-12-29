using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Notifications;

public static class AddPushSubscription
{
    public record Command(string Endpoint, string P256dh, string Auth);

    // The server POSTs to the endpoint, so only known push services are accepted.
    static readonly string[] PushHosts = ["fcm.googleapis.com", ".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"];

    [Authorize]
    [WolverinePost("/api/push/subscriptions")]
    public static IResult Handle(Command cmd, ClaimsPrincipal principal, IDocumentSession session)
    {
        if (!Uri.TryCreate(cmd.Endpoint, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps
            || !PushHosts.Any(h => uri.Host == h || (h.StartsWith('.') && uri.Host.EndsWith(h))))
            return Results.Problem("Unsupported push endpoint.", statusCode: 400);
        if (string.IsNullOrEmpty(cmd.P256dh) || string.IsNullOrEmpty(cmd.Auth)) return Results.Problem("Missing keys.", statusCode: 400);

        session.Store(new PushDevice { Id = cmd.Endpoint, UserId = principal.UserId(), P256dh = cmd.P256dh, Auth = cmd.Auth, Stamp = principal.FindFirstValue(Login.StampClaim) });
        return Results.NoContent();
    }
}
