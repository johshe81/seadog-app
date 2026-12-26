using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;
using Wolverine;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Chats;

public static class StartChat
{
    // FriendId may be your own id for a chat with only yourself. Keys: the new chat key sealed to every participant's public key.
    public record Command(Guid FriendId, Dictionary<Guid, KeyShare> Keys);

    [Authorize]
    [WolverinePost("/api/users/{userId}/chats")]
    public static (IResult, OutgoingMessages) Handle(Command cmd, [Entity("userId")] User user, ClaimsPrincipal principal, IDocumentSession session)
    {
        if (user.Id != principal.UserId()) return (Results.Problem("You can only start chats as yourself.", statusCode: 403), []);
        var notes = cmd.FriendId == user.Id;
        if (!notes && !user.Friends.Contains(cmd.FriendId)) return (Results.Problem("You can only chat with friends.", statusCode: 400), []);
        Guid[] participants = notes ? [user.Id] : [user.Id, cmd.FriendId];
        if (!Chat.SharesAreValid(cmd.Keys, participants, participants)) return (Results.Problem("The chat key must be shared with both of you.", statusCode: 400), []);

        var id = Guid.CreateVersion7();
        session.Events.StartStream<Chat>(id, new ChatStarted(id, participants, cmd.Keys));
        return (Results.Created($"/api/chats/{id}", new { id }), [new ChatChanged(id, participants)]);
    }
}
