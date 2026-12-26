using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class StartTypingTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid(), other = Guid.NewGuid();

    [Fact]
    public void Tells_everyone_else()
    {
        var chat = Fakes.Chat(me, friend, other);

        var (result, outgoing) = StartTyping.Handle(chat, Fakes.Principal(me));

        Assert.Equal(204, result.Status());
        var typing = Assert.IsType<Typing>(Assert.Single(outgoing));
        Assert.Equal(chat.Id, typing.ChatId);
        Assert.Equal(me, typing.UserId);
        Assert.Equal([friend, other], typing.Recipients);
    }

    [Fact]
    public void Tells_no_one_in_a_chat_with_yourself()
    {
        var (result, outgoing) = StartTyping.Handle(Fakes.Chat(me), Fakes.Principal(me));

        Assert.Equal(204, result.Status());
        Assert.Empty(outgoing);
    }

    [Fact]
    public void Rejects_non_participants()
    {
        var (result, outgoing) = StartTyping.Handle(Fakes.Chat(friend), Fakes.Principal(me));

        Assert.Equal(403, result.Status());
        Assert.Empty(outgoing);
    }
}
