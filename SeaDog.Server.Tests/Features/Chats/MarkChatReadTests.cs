using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class MarkChatReadTests
{
    [Fact]
    public void Stores_one_read_marker_per_chat_and_user()
    {
        var me = Guid.NewGuid();
        var chat = Fakes.Chat(me, Guid.NewGuid());
        var session = Fakes.Session();

        Assert.Equal(204, MarkChatRead.Handle(chat, Fakes.Principal(me), session).Status());

        var read = Assert.Single((ChatRead[])Fakes.CallArgs(session, "Store")[0]!);
        Assert.Equal($"{chat.Id}:{me}", read.Id);
        Assert.Equal(chat.Id, read.ChatId);
        Assert.Equal(me, read.UserId);
    }

    [Fact]
    public void Rejects_non_participants()
    {
        var session = Fakes.Session();

        Assert.Equal(403, MarkChatRead.Handle(Fakes.Chat(Guid.NewGuid()), Fakes.Principal(Guid.NewGuid()), session).Status());
        Assert.Empty(session.ReceivedCalls());
    }
}
