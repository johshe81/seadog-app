using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class UnlikeMessage
{
    [Authorize]
    [WolverineDelete("/api/chats/{chatId}/messages/{messageIndex}/likes")]
    public static (IResult, OutgoingMessages) Handle(int messageIndex, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var userId = principal.UserId();
        if (!chat.Aggregate!.Participants.Contains(userId)) return (Results.Problem("Not a participant.", statusCode: 403), []);

        var message = chat.Aggregate.Messages.ElementAtOrDefault(messageIndex);
        if (message is null) return (Results.Problem("Message not found.", statusCode: 404), []);
        if (!message.LikedBy.Contains(userId)) return (Results.NoContent(), []);

        chat.AppendOne(new MessageUnliked(messageIndex, userId));
        return (Results.NoContent(), [new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants)]);
    }
}
