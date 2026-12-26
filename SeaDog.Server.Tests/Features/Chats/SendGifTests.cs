using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Notifications;

namespace SeaDog.Server.Tests.Features.Chats;

public class SendGifTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    (IResult Result, List<object> Appended, List<object> Outgoing) Send(Chat chat, SendGif.Command cmd)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = SendGif.Handle(cmd, stream, Fakes.Principal(me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Appends_the_encrypted_gif_and_pushes_to_the_others()
    {
        var chat = Fakes.Chat(me, friend).Join(Guid.NewGuid());

        var (result, appended, outgoing) = Send(chat, new("encrypted url", 498, 280, "encrypted title", 1));

        Assert.Equal(204, result.Status());
        var sent = Assert.IsType<MessageSent>(Assert.Single(appended));
        Assert.Equal((me, "", 1), (sent.SenderId, sent.Text, sent.Epoch));
        Assert.Null(sent.Attachment);
        Assert.Equal(new Gif("encrypted url", 498, 280, "encrypted title"), sent.Gif);
        Assert.Single(outgoing.OfType<ChatChanged>());
        var push = Assert.Single(outgoing.OfType<PushRequested>());
        Assert.Equal(me, push.ActorId);
        Assert.DoesNotContain(me, push.Recipients);
        Assert.Contains(friend, push.Recipients);
        Assert.False(push.Liked);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void Blank_titles_are_dropped(string? title) =>
        Assert.Null(Assert.IsType<MessageSent>(Assert.Single(Send(Fakes.Chat(me, friend), new("url", 1, 1, title, 0)).Appended)).Gif!.Title);

    [Theory]
    [InlineData(null, null)]
    [InlineData("", null)]
    [InlineData("long", null)]
    [InlineData("url", "long")]
    public void Rejects_missing_or_oversized_fields(string? url, string? title)
    {
        string? Expand(string? s) => s == "long" ? new string('x', SendGif.MaxEncryptedLength + 1) : s;

        var (result, appended, outgoing) = Send(Fakes.Chat(me, friend), new(Expand(url)!, 1, 1, Expand(title), 0));

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
        Assert.Empty(outgoing);
    }

    [Theory]
    [InlineData(0, 100)]
    [InlineData(100, 0)]
    [InlineData(-1, 100)]
    [InlineData(SendGif.MaxDimension + 1, 100)]
    [InlineData(100, SendGif.MaxDimension + 1)]
    public void Rejects_bad_dimensions(int width, int height)
    {
        var (result, appended, _) = Send(Fakes.Chat(me, friend), new("url", width, height, null, 0));

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Accepts_the_maximum_dimensions() => Assert.Equal(204, Send(Fakes.Chat(me, friend), new("url", SendGif.MaxDimension, SendGif.MaxDimension, null, 0)).Result.Status());

    [Fact]
    public void Rejects_an_old_epoch() => Assert.Equal(409, Send(Fakes.Chat(me, friend).Join(Guid.NewGuid()), new("url", 1, 1, null, 0)).Result.Status());

    [Fact]
    public void Rejects_non_participants()
    {
        var (result, appended, outgoing) = Send(Fakes.Chat(friend), new("url", 1, 1, null, 0));

        Assert.Equal(403, result.Status());
        Assert.Empty(appended);
        Assert.Empty(outgoing);
    }
}

public class GifTests
{
    [Theory]
    [InlineData("https://static.klipy.com/a.gif", true)]
    [InlineData("https://static1.klipy.com/a.gif", true)]
    [InlineData("https://STATIC2.klipy.com/a.gif", true)]
    [InlineData(null, false)]
    [InlineData("/a.gif", false)]
    [InlineData("http://static.klipy.com/a.gif", false)]
    [InlineData("https://static.klipy.com:8443/a.gif", false)]
    [InlineData("https://user@static.klipy.com/a.gif", false)]
    [InlineData("https://static.klipy.com.evil.com/a.gif", false)]
    [InlineData("https://api.klipy.com/a.gif", false)]
    [InlineData("javascript:alert(1)", false)]
    public void Recognizes_klipys_cdn(string? url, bool expected) => Assert.Equal(expected, Gif.IsKlipyMedia(url));
}
