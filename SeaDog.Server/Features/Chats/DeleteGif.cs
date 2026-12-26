using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class DeleteGif
{
    [Authorize]
    [WolverineDelete("/api/chats/{chatId}/messages/{messageIndex}/gif")]
    public static (IResult, OutgoingMessages) Handle(int messageIndex, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var me = principal.UserId();
        if (!chat.Aggregate!.Participants.Contains(me)) return (Results.Problem("Not a participant.", statusCode: 403), []);
        var message = chat.Aggregate.Messages.ElementAtOrDefault(messageIndex);
        if (message?.Gif is null || messageIndex < chat.Aggregate.FirstVisibleMessage(me)) return (Results.Problem("Message not found.", statusCode: 404), []);
        if (message.SenderId != me) return (Results.Problem("You can only delete GIFs you sent.", statusCode: 403), []);

        chat.AppendOne(new GifDeleted(messageIndex));
        return (Results.NoContent(), [new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants)]);
    }
}
