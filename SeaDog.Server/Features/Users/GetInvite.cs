using Microsoft.AspNetCore.RateLimiting;

namespace SeaDog.Server.Features.Users;

public static class GetInvite
{
    // The invited email is never returned, since anyone holding the link can call this; only the admin setup link asks for one.
    public record Response(bool NeedsEmail);

    [EnableRateLimiting(Login.RateLimit)]

    [WolverineGet("/api/invites/{token}")]
    public static async Task<IResult> Handle(string token, IQuerySession session, AdminSetup setup)
    {
        var invite = await session.LoadAsync<Invite>(token);
        if (setup.Matches(token) && invite is null) return Results.Ok(new Response(true));
        if (invite?.Status != InviteStatus.Approved) return Results.Problem("This invite link is invalid or has already been used.", statusCode: 404);
        return Results.Ok(new Response(false));
    }
}
