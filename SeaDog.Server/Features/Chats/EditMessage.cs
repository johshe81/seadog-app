using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class EditMessage
{
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(3);

    // Text and Preview's title are encrypted with the key of the message's own epoch. Preview replaces the old one, since the link may have changed.
    public record Command(string Text, LinkPreview? Preview = null);

    [Authorize]
    [WolverinePut("/api/chats/{chatId}/messages/{messageIndex}")]
    public static (IResult, OutgoingMessages) Handle(int messageIndex, Command cmd, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var me = principal.UserId();
        var message = chat.Aggregate!.Messages.ElementAtOrDefault(messageIndex);
        if (message is null || message.SenderId != me) return (Results.Problem("Message not found.", statusCode: 404), []);
        if (message.Attachment is not null || message.Gif is not null || message.Text == "") return (Results.Problem("Only text messages can be edited.", statusCode: 400), []);
        if (string.IsNullOrWhiteSpace(cmd.Text)) return (Results.Problem("Message is empty.", statusCode: 400), []);
        if (cmd.Text.Length > Chat.MaxEncryptedTextLength) return (Results.Problem("Message is too long.", statusCode: 400), []);
        if (!LinkPreview.IsValid(cmd.Preview)) return (Results.Problem("Link preview title is too long.", statusCode: 400), []);
        var now = DateTimeOffset.UtcNow;
        if (now - message.SentAt > Window) return (Results.Problem("Messages can only be edited within 3 minutes of sending.", statusCode: 400), []);

        var preview = LinkPreview.OrNull(cmd.Preview);
        chat.AppendOne(new MessageEdited(messageIndex, cmd.Text, now, preview));
        var outgoing = new OutgoingMessages { new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants) };
        // Clients choose ImageId, so it may name a file another message still shows.
        if (message.Preview?.ImageId is { } old && old != preview?.ImageId
            && !chat.Aggregate.Messages.Where((_, i) => i != messageIndex).Any(m => m.Attachment?.Id == old || m.Preview?.ImageId == old))
            outgoing.Add(new StoredFileUnused(Attachment.Key(chat.Aggregate.Id, old)));
        return (Results.NoContent(), outgoing);
    }
}
