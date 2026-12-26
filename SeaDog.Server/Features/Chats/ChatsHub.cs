using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace SeaDog.Server.Features.Chats;

[Authorize]
public class ChatsHub : Hub;

public record ChatChanged(Guid ChatId, Guid[] Participants);

public static class ChatChangedHandler
{
    // ponytail: in-memory SignalR reaches only this instance's connections; add a Redis backplane if the server scales out.
    public static Task Handle(ChatChanged msg, IHubContext<ChatsHub> hub) =>
        hub.Clients.Users(msg.Participants.Select(p => p.ToString()).ToList()).SendAsync("chatChanged", msg.ChatId);
}

public record Typing(Guid ChatId, Guid UserId, Guid[] Recipients);

public static class TypingHandler
{
    public static Task Handle(Typing msg, IHubContext<ChatsHub> hub) =>
        hub.Clients.Users(msg.Recipients.Select(p => p.ToString()).ToList()).SendAsync("typing", msg.ChatId, msg.UserId);
}
