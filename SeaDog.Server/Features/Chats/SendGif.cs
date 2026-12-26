using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Notifications;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class SendGif
{
    public const int MaxDimension = 2000;
    // Ciphertext of a URL or a 200-character title.
    public const int MaxEncryptedLength = 2000;

    // Url and Title are encrypted with the key of Epoch, so the server can't check the URL is Klipy's; clients do before showing it.
    public record Command(string Url, int Width, int Height, string? Title, int Epoch);

    [Authorize]
    [WolverinePost("/api/chats/{chatId}/gifs")]
    public static (IResult, OutgoingMessages) Handle(Command cmd, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var senderId = principal.UserId();
        if (!chat.Aggregate!.Participants.Contains(senderId)) return (Results.Problem("Not a participant.", statusCode: 403), []);
        if (cmd.Url is not { Length: > 0 and <= MaxEncryptedLength } || cmd.Title?.Length > MaxEncryptedLength) return (Results.Problem("Invalid GIF.", statusCode: 400), []);
        if (cmd.Width is < 1 or > MaxDimension || cmd.Height is < 1 or > MaxDimension) return (Results.Problem($"GIF width and height must be between 1 and {MaxDimension}.", statusCode: 400), []);
        if (cmd.Epoch != chat.Aggregate.Epoch) return (Results.Problem(Chat.Changed, statusCode: 409), []);

        var gif = new Gif(cmd.Url, cmd.Width, cmd.Height, string.IsNullOrEmpty(cmd.Title) ? null : cmd.Title);
        chat.AppendOne(new MessageSent(senderId, "", DateTimeOffset.UtcNow, cmd.Epoch, Gif: gif));
        return (Results.NoContent(), [new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants), PushRequested.ToOthers(chat.Aggregate, senderId)]);
    }
}
