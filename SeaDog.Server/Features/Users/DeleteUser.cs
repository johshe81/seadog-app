using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Users;

public static class DeleteUser
{
    // The document and its photos hold all of the user's personal data, so deleting them erases it; chats and events keep only the id.
    [Authorize(Roles = Roles.Admin)]
    [WolverineDelete("/api/users/{userId}")]
    public static (IResult, OutgoingMessages) Handle([Entity("userId")] User user, ClaimsPrincipal principal, IDocumentSession session)
    {
        if (user.Id == principal.UserId()) return (Results.Problem("You cannot delete yourself.", statusCode: 400), []);

        session.Delete(user);
        var outgoing = new OutgoingMessages { new UserDeleted(user.Id) };
        if (user.AvatarId is { } avatar) outgoing.Add(new StoredFileUnused(SetAvatar.Key(user.Id, avatar)));
        foreach (var photo in user.FriendAvatars.Values) outgoing.Add(new StoredFileUnused(SetFriendAvatar.Key(user.Id, photo)));
        return (Results.NoContent(), outgoing);
    }
}
