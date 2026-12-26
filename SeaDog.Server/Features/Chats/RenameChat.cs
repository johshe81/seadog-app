using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class RenameChat
{
    // Title is encrypted with the key of Epoch, which must be current; "" goes back to the first message.
    public record Command(string? Title, int Epoch);

    [Authorize]
    [WolverinePut("/api/chats/{chatId}/title")]
    public static (IResult, OutgoingMessages) Handle(Command cmd, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var me = principal.UserId();
        if (!chat.Aggregate!.Participants.Contains(me)) return (Results.Problem("Not a participant.", statusCode: 403), []);
        var title = cmd.Title ?? "";
        if (title.Length > Chat.MaxEncryptedTitleLength) return (Results.Problem("Title is too long.", statusCode: 400), []);
        if (cmd.Epoch != chat.Aggregate.Epoch) return (Results.Problem(Chat.Changed, statusCode: 409), []);

        chat.AppendOne(new ChatRenamed(me, title, cmd.Epoch));
        return (Results.NoContent(), [new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants)]);
    }
}
