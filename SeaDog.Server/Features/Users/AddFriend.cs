using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Users;

public static class AddFriend
{
    public record Command(Guid FriendId);

    [Authorize]
    [WolverinePost("/api/users/{userId}/friends")]
    public static async Task<IResult> Handle(Command cmd, [Entity("userId")] User user, ClaimsPrincipal principal, IDocumentSession session)
    {
        if (user.Id != principal.UserId()) return Results.Problem("You can only add friends for yourself.", statusCode: 403);
        if (user.Id == cmd.FriendId) return Results.Problem("You cannot befriend yourself.", statusCode: 400);
        if (user.Friends.Contains(cmd.FriendId)) return Results.Problem("Already friends.", statusCode: 409);
        if (await session.LoadAsync<User>(cmd.FriendId) is not { } friend) return Results.Problem("User not found.", statusCode: 404);

        user.Apply(new FriendAdded(friend.Id));
        friend.Apply(new FriendAdded(user.Id));
        session.Save(user);
        session.Save(friend);
        return Results.NoContent();
    }
}
