using Microsoft.AspNetCore.Authorization;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Users;

public static class UnblockUser
{
    [Authorize(Roles = Roles.Admin)]
    [WolverinePost("/api/users/{userId}/unblock")]
    public static IResult Handle([Entity("userId")] User user, IDocumentSession session)
    {
        if (!user.Blocked) return Results.NoContent();

        user.Apply(new UserUnblocked());
        session.Save(user);
        return Results.NoContent();
    }
}
