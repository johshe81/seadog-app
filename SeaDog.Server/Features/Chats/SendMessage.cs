using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Notifications;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class SendMessage
{
    // Text and Preview's title are encrypted with the key of Epoch, which must still be current so everyone who can see the message can read it.
    public record Command(string Text, int Epoch, LinkPreview? Preview = null);
    // Index lets the sender add a link preview that wasn't ready yet (AddLinkPreview).
    public record Response(int Index);

    [Authorize]
    [WolverinePost("/api/chats/{chatId}/messages")]
    public static (IResult, OutgoingMessages) Handle(Command cmd, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var senderId = principal.UserId();
        if (!chat.Aggregate!.Participants.Contains(senderId)) return (Results.Problem("Not a participant.", statusCode: 403), []);
        if (string.IsNullOrWhiteSpace(cmd.Text)) return (Results.Problem("Message is empty.", statusCode: 400), []);
        if (cmd.Text.Length > Chat.MaxEncryptedTextLength) return (Results.Problem("Message is too long.", statusCode: 400), []);
        if (!LinkPreview.IsValid(cmd.Preview)) return (Results.Problem("Link preview title is too long.", statusCode: 400), []);
        if (cmd.Epoch != chat.Aggregate.Epoch) return (Results.Problem(Chat.Changed, statusCode: 409), []);

        var index = chat.Aggregate.Messages.Count;
        chat.AppendOne(new MessageSent(senderId, cmd.Text, DateTimeOffset.UtcNow, cmd.Epoch, Preview: LinkPreview.OrNull(cmd.Preview)));
        return (Results.Ok(new Response(index)), [new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants), PushRequested.ToOthers(chat.Aggregate, senderId)]);
    }
}
