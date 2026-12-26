using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class AddLinkPreviewTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();
    readonly LinkPreview preview = new("title", Guid.NewGuid());

    (IResult Result, List<object> Appended, List<object> Outgoing) Add(Chat chat, int index, LinkPreview? preview = null)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = AddLinkPreview.Handle(index, preview ?? this.preview, stream, Fakes.Principal(me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Adds_the_preview_without_marking_the_message_edited()
    {
        var chat = Fakes.Chat(me, friend).Send(me, "link");

        var (result, appended, outgoing) = Add(chat, 0);

        Assert.Equal(204, result.Status());
        var added = Assert.IsType<LinkPreviewAdded>(Assert.Single(appended));
        Assert.Equal((0, preview), (added.MessageIndex, added.Preview));
        Assert.Single(outgoing.OfType<ChatChanged>());
        chat.Apply(added);
        Assert.Equal(preview, chat.Messages[0].Preview);
        Assert.Null(chat.Messages[0].EditedAt);
    }

    [Fact]
    public void A_message_that_already_has_one_keeps_it()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("first", null)));

        var (result, appended, _) = Add(chat, 0);

        Assert.Equal(409, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Someone_elses_message_is_not_found() => Assert.Equal(404, Add(Fakes.Chat(me, friend).Send(friend, "link"), 0).Result.Status());

    [Fact]
    public void Missing_message_is_not_found() => Assert.Equal(404, Add(Fakes.Chat(me, friend), 2).Result.Status());

    [Fact]
    public void Gifs_have_no_preview()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, Gif: new Gif("https://static.klipy.com/a.gif", 200, 100)));

        Assert.Equal(400, Add(chat, 0).Result.Status());
    }

    [Fact]
    public void Attachments_have_no_preview()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, new Attachment(Guid.NewGuid(), "image/png")));

        Assert.Equal(400, Add(chat, 0).Result.Status());
    }

    [Fact]
    public void Rejects_old_messages()
    {
        var chat = Fakes.Chat(me, friend).Send(me, "link", DateTimeOffset.UtcNow - EditMessage.Window - TimeSpan.FromSeconds(1));

        var (result, appended, _) = Add(chat, 0);

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Rejects_a_title_that_is_too_long() =>
        Assert.Equal(400, Add(Fakes.Chat(me, friend).Send(me, "link"), 0, new LinkPreview(new string('x', LinkPreview.MaxEncryptedTitleLength + 1), null)).Result.Status());

    [Fact]
    public void Rejects_an_empty_preview() => Assert.Equal(400, Add(Fakes.Chat(me, friend).Send(me, "link"), 0, new LinkPreview("", null)).Result.Status());
}
