using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

// A message is sent without waiting for its link's preview; the sender adds it here once it's ready, without marking the message edited.
public static class AddLinkPreview
{
    [Authorize]
    [WolverinePut("/api/chats/{chatId}/messages/{messageIndex}/preview")]
    public static (IResult, OutgoingMessages) Handle(int messageIndex, LinkPreview preview, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var message = chat.Aggregate!.Messages.ElementAtOrDefault(messageIndex);
        if (message is null || message.SenderId != principal.UserId()) return (Results.Problem("Message not found.", statusCode: 404), []);
        if (message.Attachment is not null || message.Gif is not null || message.Text == "") return (Results.Problem("Only text messages have link previews.", statusCode: 400), []);
        if (DateTimeOffset.UtcNow - message.SentAt > EditMessage.Window) return (Results.Problem("Too late to add a link preview.", statusCode: 400), []);
        if (!LinkPreview.IsValid(preview)) return (Results.Problem("Link preview title is too long.", statusCode: 400), []);
        if (LinkPreview.OrNull(preview) is not { } added) return (Results.Problem("Link preview is empty.", statusCode: 400), []);
        if (message.Preview is not null) return (Results.Problem("Message already has a link preview.", statusCode: 409), []);

        chat.AppendOne(new LinkPreviewAdded(messageIndex, added));
        return (Results.NoContent(), [new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants)]);
    }
}
