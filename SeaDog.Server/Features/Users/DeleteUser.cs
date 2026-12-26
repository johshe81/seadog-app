using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Users;

public static class DeleteUser
{
    // The document holds all of the user's personal data, so deleting it erases them; chats and events keep only the id.
    [Authorize(Roles = Roles.Admin)]
    [WolverineDelete("/api/users/{userId}")]
    public static (IResult, OutgoingMessages) Handle([Entity("userId")] User user, ClaimsPrincipal principal, IDocumentSession session)
    {
        if (user.Id == principal.UserId()) return (Results.Problem("You cannot delete yourself.", statusCode: 400), []);

        session.Delete(user);
        return (Results.NoContent(), [new UserDeleted(user.Id)]);
    }
}
