using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;
using Wolverine;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Chats;

public static class AddParticipant
{
    // Epoch is the one the client last saw; Keys and Title belong to the new epoch the join starts (see ParticipantAdded).
    public record Command(int Epoch, Dictionary<Guid, KeyShare> Keys, string? Title);

    [Authorize]
    [WolverinePost("/api/chats/{chatId}/participants/{userId}")]
    public static (IResult, OutgoingMessages) Handle(Command cmd, [WriteAggregate("chatId")] IEventStream<Chat> chat, [Entity("userId")] User user, ClaimsPrincipal principal)
    {
        var me = principal.UserId();
        var participants = chat.Aggregate!.Participants;
        if (!participants.Contains(me)) return (Results.Problem("Not a participant.", statusCode: 403), []);
        if (!user.Friends.Contains(me)) return (Results.Problem("You can only add friends.", statusCode: 400), []);
        if (participants.Contains(user.Id)) return (Results.Problem("Already in this chat.", statusCode: 409), []);
        if (cmd.Epoch != chat.Aggregate.Epoch) return (Results.Problem(Chat.Changed, statusCode: 409), []);
        Guid[] after = [.. participants, user.Id];
        if (!Chat.SharesAreValid(cmd.Keys, after, me, user.Id)) return (Results.Problem("The new chat key must be shared with you and them.", statusCode: 400), []);
        var title = cmd.Title ?? "";
        if (title.Length > Chat.MaxEncryptedTitleLength) return (Results.Problem("Title is too long.", statusCode: 400), []);

        chat.AppendOne(new ParticipantAdded(user.Id, cmd.Keys, title));
        return (Results.NoContent(), [new ChatChanged(chat.Id, after)]);
    }
}
