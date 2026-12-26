using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Notifications;

namespace SeaDog.Server.Tests.Features.Chats;

public class LikeMessageTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    (IResult Result, List<object> Appended, List<object> Outgoing) Like(Chat chat, int index, Guid userId)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = LikeMessage.Handle(index, stream, Fakes.Principal(userId));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Likes_and_notifies_the_sender()
    {
        var chat = Fakes.Chat(me, friend).Send(friend, "hi");

        var (result, appended, outgoing) = Like(chat, 0, me);

        Assert.Equal(204, result.Status());
        Assert.Equal(new MessageLiked(0, me), Assert.Single(appended));
        Assert.Single(outgoing.OfType<ChatChanged>());
        var push = Assert.Single(outgoing.OfType<PushRequested>());
        Assert.Equal([friend], push.Recipients);
        Assert.Equal(me, push.ActorId);
        Assert.True(push.Liked);
    }

    [Fact]
    public void Liking_twice_is_a_no_op()
    {
        var chat = Fakes.Chat(me, friend).Send(friend, "hi");
        chat.Apply(new MessageLiked(0, me));

        var (result, appended, outgoing) = Like(chat, 0, me);

        Assert.Equal(204, result.Status());
        Assert.Empty(appended);
        Assert.Empty(outgoing);
    }

    [Fact]
    public void Own_messages_cannot_be_liked() =>
        Assert.Equal(400, Like(Fakes.Chat(me, friend).Send(me, "hi"), 0, me).Result.Status());

    [Fact]
    public void Messages_from_before_joining_are_not_found()
    {
        var newcomer = Guid.NewGuid();
        var chat = Fakes.Chat(me, friend).Send(friend, "hi");
        chat.Join(newcomer);

        Assert.Equal(404, Like(chat, 0, newcomer).Result.Status());
    }

    [Fact]
    public void Missing_message_is_not_found() => Assert.Equal(404, Like(Fakes.Chat(me, friend), 0, me).Result.Status());

    [Fact]
    public void Rejects_non_participants() =>
        Assert.Equal(403, Like(Fakes.Chat(friend).Send(friend, "hi"), 0, me).Result.Status());
}
