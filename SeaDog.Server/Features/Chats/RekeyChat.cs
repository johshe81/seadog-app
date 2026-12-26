using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

// Clients call this when GetChat says NeedsNewKey: someone reset their password, so the current key was sealed to a key they lost.
public static class RekeyChat
{
    public record Command(int Epoch, Dictionary<Guid, KeyShare> Keys, string? Title);

    [Authorize]
    [WolverinePost("/api/chats/{chatId}/keys")]
    public static (IResult, OutgoingMessages) Handle(Command cmd, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var me = principal.UserId();
        if (!chat.Aggregate!.Participants.Contains(me)) return (Results.Problem("Not a participant.", statusCode: 403), []);
        if (cmd.Epoch != chat.Aggregate.Epoch) return (Results.Problem(Chat.Changed, statusCode: 409), []);
        if (!Chat.SharesAreValid(cmd.Keys, chat.Aggregate.Participants, me)) return (Results.Problem("The new chat key must be shared with you.", statusCode: 400), []);
        var title = cmd.Title ?? "";
        if (title.Length > Chat.MaxEncryptedTitleLength) return (Results.Problem("Title is too long.", statusCode: 400), []);

        chat.AppendOne(new ChatRekeyed(cmd.Keys, title));
        return (Results.NoContent(), [new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants)]);
    }
}
