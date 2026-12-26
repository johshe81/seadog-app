using Microsoft.AspNetCore.SignalR;
using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class ChatChangedHandlerTests
{
    [Fact]
    public async Task Notifies_every_participant()
    {
        Guid chatId = Guid.NewGuid(), a = Guid.NewGuid(), b = Guid.NewGuid();
        var hub = Substitute.For<IHubContext<ChatsHub>>();
        IReadOnlyList<string>? users = null;
        var proxy = Substitute.For<IClientProxy>();
        hub.Clients.Users(Arg.Do<IReadOnlyList<string>>(u => users = u)).Returns(proxy);

        await ChatChangedHandler.Handle(new ChatChanged(chatId, [a, b]), hub);

        Assert.Equal([a.ToString(), b.ToString()], users);
        await proxy.Received().SendCoreAsync("chatChanged", Arg.Is<object?[]>(args => args.Single()!.Equals(chatId)), Arg.Any<CancellationToken>());
    }
}

public class TypingHandlerTests
{
    [Fact]
    public async Task Tells_the_recipients_who_is_typing_where()
    {
        Guid chatId = Guid.NewGuid(), typist = Guid.NewGuid(), friend = Guid.NewGuid();
        var hub = Substitute.For<IHubContext<ChatsHub>>();
        IReadOnlyList<string>? users = null;
        var proxy = Substitute.For<IClientProxy>();
        hub.Clients.Users(Arg.Do<IReadOnlyList<string>>(u => users = u)).Returns(proxy);

        await TypingHandler.Handle(new Typing(chatId, typist, [friend]), hub);

        Assert.Equal([friend.ToString()], users);
        await proxy.Received().SendCoreAsync("typing", Arg.Is<object?[]>(args => args[0]!.Equals(chatId) && args[1]!.Equals(typist)), Arg.Any<CancellationToken>());
    }
}
