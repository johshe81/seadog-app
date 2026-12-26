using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class DenyInvite
{
    [Authorize(Roles = Roles.Admin)]
    [WolverinePost("/api/invites/{id}/deny")]
    public static async Task<IResult> Handle(string id, IDocumentSession session)
    {
        var invite = await session.LoadAsync<Invite>(id);
        if (invite is null) return Results.Problem("Invite not found.", statusCode: 404);
        if (invite.Status != InviteStatus.Pending) return Results.Problem("Invite is not pending.", statusCode: 409);

        session.Delete(invite);
        return Results.NoContent();
    }
}
