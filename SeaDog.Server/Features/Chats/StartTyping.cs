using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class StartTyping
{
    [Authorize]
    [WolverinePost("/api/chats/{chatId}/typing")]
    public static (IResult, OutgoingMessages) Handle([ReadAggregate("chatId")] Chat chat, ClaimsPrincipal principal)
    {
        var me = principal.UserId();
        if (!chat.Participants.Contains(me)) return (Results.Problem("Not a participant.", statusCode: 403), []);

        var others = chat.Participants.Where(p => p != me).ToArray();
        return (Results.NoContent(), others.Length == 0 ? [] : [new Typing(chat.Id, me, others)]);
    }
}
