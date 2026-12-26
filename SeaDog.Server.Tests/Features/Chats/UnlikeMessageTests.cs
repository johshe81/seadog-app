using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class UnlikeMessageTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    (IResult Result, List<object> Appended, List<object> Outgoing) Unlike(Chat chat, int index)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = UnlikeMessage.Handle(index, stream, Fakes.Principal(me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Removes_the_like()
    {
        var chat = Fakes.Chat(me, friend).Send(friend, "hi");
        chat.Apply(new MessageLiked(0, me));

        var (result, appended, outgoing) = Unlike(chat, 0);

        Assert.Equal(204, result.Status());
        Assert.Equal(new MessageUnliked(0, me), Assert.Single(appended));
        Assert.Single(outgoing.OfType<ChatChanged>());
    }

    [Fact]
    public void Not_liked_is_a_no_op()
    {
        var (result, appended, _) = Unlike(Fakes.Chat(me, friend).Send(friend, "hi"), 0);

        Assert.Equal(204, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Missing_message_is_not_found() => Assert.Equal(404, Unlike(Fakes.Chat(me, friend), 0).Result.Status());

    [Fact]
    public void Rejects_non_participants() => Assert.Equal(403, Unlike(Fakes.Chat(friend).Send(friend, "hi"), 0).Result.Status());
}
