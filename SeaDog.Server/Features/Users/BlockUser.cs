using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Users;

public static class BlockUser
{
    [Authorize(Roles = Roles.Admin)]
    [WolverinePost("/api/users/{userId}/block")]
    public static (IResult, OutgoingMessages) Handle([Entity("userId")] User user, ClaimsPrincipal principal, IDocumentSession session)
    {
        if (user.Id == principal.UserId()) return (Results.Problem("You cannot block yourself.", statusCode: 400), []);
        if (user.Blocked) return (Results.NoContent(), []);

        var blocked = new UserBlocked(user.Id);
        user.Apply(blocked);
        session.Save(user);
        return (Results.NoContent(), [blocked]);
    }
}
