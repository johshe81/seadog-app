using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Chats;

// Plain document, not a chat event: opening a chat shouldn't grow the stream or race SendMessage on its version.
public class ChatRead
{
    public string Id { get; set; } = "";
    public Guid ChatId { get; set; }
    public Guid UserId { get; set; }
    public DateTimeOffset ReadAt { get; set; }
}

public static class MarkChatRead
{
    [Authorize]
    [WolverinePost("/api/chats/{chatId}/read")]
    public static IResult Handle([ReadAggregate("chatId")] Chat chat, ClaimsPrincipal principal, IDocumentSession session)
    {
        var me = principal.UserId();
        if (!chat.Participants.Contains(me)) return Results.Problem("Not a participant.", statusCode: 403);

        session.Store(new ChatRead { Id = $"{chat.Id}:{me}", ChatId = chat.Id, UserId = me, ReadAt = DateTimeOffset.UtcNow });
        return Results.NoContent();
    }
}
