using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class DeleteGifTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    Chat ChatWithGif(Guid sender)
    {
        var chat = Fakes.Chat(me, friend).Send(me, "hi");
        chat.Apply(new MessageSent(sender, "", DateTimeOffset.UtcNow, 0, Gif: new Gif("https://static.klipy.com/a.gif", 200, 100)));
        return chat;
    }

    (IResult Result, List<object> Appended, List<object> Outgoing) Delete(Chat chat, int index, Guid? caller = null)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = DeleteGif.Handle(index, stream, Fakes.Principal(caller ?? me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Deletes_own_gif()
    {
        var chat = ChatWithGif(me);

        var (result, appended, outgoing) = Delete(chat, 1);

        Assert.Equal(204, result.Status());
        Assert.Equal(new GifDeleted(1), Assert.Single(appended));
        var changed = Assert.Single(outgoing);
        Assert.Equal(new ChatChanged(chat.Id, chat.Participants), changed);
    }

    [Fact]
    public void Only_the_sender_can_delete()
    {
        var (result, appended, outgoing) = Delete(ChatWithGif(friend), 1);

        Assert.Equal(403, result.Status());
        Assert.Equal("You can only delete GIFs you sent.", result.Detail());
        Assert.Empty(appended);
        Assert.Empty(outgoing);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(2)]
    [InlineData(-1)]
    public void Messages_without_a_gif_or_out_of_range_are_not_found(int index)
    {
        var (result, appended, _) = Delete(ChatWithGif(me), index);

        Assert.Equal(404, result.Status());
        Assert.Equal("Message not found.", result.Detail());
        Assert.Empty(appended);
    }

    [Fact]
    public void Already_deleted_gif_is_not_found()
    {
        var chat = ChatWithGif(me);
        chat.Apply(new GifDeleted(1));

        Assert.Equal(404, Delete(chat, 1).Result.Status());
    }

    [Fact]
    public void Gifs_from_before_joining_are_not_found()
    {
        var newcomer = Guid.NewGuid();
        var chat = ChatWithGif(newcomer);
        chat.Join(newcomer);

        Assert.Equal(404, Delete(chat, 1, newcomer).Result.Status());
    }

    [Fact]
    public void Rejects_non_participants()
    {
        var (result, appended, _) = Delete(ChatWithGif(me), 1, Guid.NewGuid());

        Assert.Equal(403, result.Status());
        Assert.Equal("Not a participant.", result.Detail());
        Assert.Empty(appended);
    }
}
