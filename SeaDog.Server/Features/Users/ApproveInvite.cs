using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class ApproveInvite
{
    // TwoFactorOff registers the user with 2FA turned off, e.g. for test users.
    public record Command(bool TwoFactorOff = false);

    [Authorize(Roles = Roles.Admin)]
    [WolverinePost("/api/invites/{id}/approve")]
    public static async Task<IResult> Handle(Command cmd, string id, IDocumentSession session)
    {
        var invite = await session.LoadAsync<Invite>(id);
        if (invite is null) return Results.Problem("Invite not found.", statusCode: 404);
        if (invite.Status != InviteStatus.Pending) return Results.Problem("Invite is not pending.", statusCode: 409);

        invite.Status = InviteStatus.Approved;
        invite.TwoFactorOff = cmd.TwoFactorOff;
        session.Store(invite);
        return Results.NoContent();
    }
}
