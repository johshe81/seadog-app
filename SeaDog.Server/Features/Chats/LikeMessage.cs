using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Notifications;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class LikeMessage
{
    // ponytail: messages are addressed by list position (append-only, and existing events have no id); add message ids if delete ever ships.
    [Authorize]
    [WolverinePost("/api/chats/{chatId}/messages/{messageIndex}/likes")]
    public static (IResult, OutgoingMessages) Handle(int messageIndex, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var userId = principal.UserId();
        if (!chat.Aggregate!.Participants.Contains(userId)) return (Results.Problem("Not a participant.", statusCode: 403), []);

        var message = chat.Aggregate.Messages.ElementAtOrDefault(messageIndex);
        if (message is null || messageIndex < chat.Aggregate.FirstVisibleMessage(userId)) return (Results.Problem("Message not found.", statusCode: 404), []);
        if (message.SenderId == userId) return (Results.Problem("You can't like your own message.", statusCode: 400), []);
        if (message.LikedBy.Contains(userId)) return (Results.NoContent(), []);

        chat.AppendOne(new MessageLiked(messageIndex, userId));
        return (Results.NoContent(), [new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants), new PushRequested(chat.Aggregate.Id, userId, [message.SenderId], true)]);
    }
}
