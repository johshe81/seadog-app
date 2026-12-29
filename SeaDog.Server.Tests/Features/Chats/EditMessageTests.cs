using SeaDog.Server.Common;
using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class EditMessageTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    (IResult Result, List<object> Appended, List<object> Outgoing) Edit(Chat chat, int index, string text, LinkPreview? preview = null)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = EditMessage.Handle(index, new(text, preview), stream, Fakes.Principal(me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Edits_own_recent_message_even_after_a_new_epoch()
    {
        var chat = Fakes.Chat(me, friend).Send(me, "helo").Join(Guid.NewGuid());

        var (result, appended, outgoing) = Edit(chat, 0, "hello");

        Assert.Equal(204, result.Status());
        Assert.Equal(0, Assert.IsType<MessageEdited>(Assert.Single(appended)).MessageIndex);
        Assert.Equal("hello", ((MessageEdited)appended[0]).Text);
        Assert.Single(outgoing.OfType<ChatChanged>());
    }

    [Fact]
    public void Limits_the_length_of_the_text()
    {
        var (result, appended, _) = Edit(Fakes.Chat(me, friend).Send(me, "helo"), 0, new string('x', Chat.MaxEncryptedTextLength + 1));

        Assert.Equal((400, "Message is too long."), (result.Status(), result.Detail()));
        Assert.Empty(appended);
    }

    [Fact]
    public void Replaces_the_link_preview_and_drops_it_when_the_link_is_gone()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "old link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("old", null)));
        var preview = new LinkPreview("new", Guid.NewGuid());

        var (_, appended, _) = Edit(chat, 0, "new link", preview);
        Assert.Equal(preview, Assert.IsType<MessageEdited>(Assert.Single(appended)).Preview);
        chat.Apply((MessageEdited)appended[0]);
        Assert.Equal(preview, chat.Messages[0].Preview);

        chat.Apply(new MessageEdited(0, "no link", DateTimeOffset.UtcNow));
        Assert.Null(chat.Messages[0].Preview);
    }

    [Fact]
    public void Deletes_a_preview_image_the_edit_replaces_or_drops()
    {
        var old = Guid.NewGuid();
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "a link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("a", old)));

        Assert.Equal([new StoredFileUnused(Attachment.Key(chat.Id, old))], Edit(chat, 0, "another link", new LinkPreview("b", Guid.NewGuid())).Outgoing.OfType<StoredFileUnused>());
        Assert.Equal([new StoredFileUnused(Attachment.Key(chat.Id, old))], Edit(chat, 0, "no link").Outgoing.OfType<StoredFileUnused>());
    }

    [Fact]
    public void Keeps_a_preview_image_the_edit_keeps()
    {
        var image = Guid.NewGuid();
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "a link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("a", image)));

        Assert.Empty(Edit(chat, 0, "same link, new words", new LinkPreview("a, resealed", image)).Outgoing.OfType<StoredFileUnused>());
    }

    [Fact]
    public void Never_deletes_a_file_another_message_uses()
    {
        Guid photo = Guid.NewGuid(), image = Guid.NewGuid();
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(friend, "", DateTimeOffset.UtcNow, 0, new Attachment(photo, "image/png")));
        chat.Apply(new MessageSent(friend, "a link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("a", image)));
        chat.Apply(new MessageSent(me, "not my photo", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("b", photo)));
        chat.Apply(new MessageSent(me, "not my image", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("c", image)));

        Assert.Empty(Edit(chat, 2, "edited").Outgoing.OfType<StoredFileUnused>());
        Assert.Empty(Edit(chat, 3, "edited").Outgoing.OfType<StoredFileUnused>());
    }

    [Fact]
    public void A_refused_edit_deletes_nothing()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "a link", DateTimeOffset.UtcNow.AddHours(-1), 0, Preview: new LinkPreview("a", Guid.NewGuid())));

        Assert.Empty(Edit(chat, 0, "too late").Outgoing);
    }

    [Fact]
    public void Rejects_a_preview_title_that_is_too_long() =>
        Assert.Equal(400, Edit(Fakes.Chat(me, friend).Send(me, "hi"), 0, "x", new LinkPreview(new string('x', LinkPreview.MaxEncryptedTitleLength + 1), null)).Result.Status());

    [Fact]
    public void Someone_elses_message_is_not_found() =>
        Assert.Equal(404, Edit(Fakes.Chat(me, friend).Send(friend, "hi"), 0, "x").Result.Status());

    [Fact]
    public void Missing_message_is_not_found() => Assert.Equal(404, Edit(Fakes.Chat(me, friend), 3, "x").Result.Status());

    [Fact]
    public void Attachments_cannot_be_edited()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, new Attachment(Guid.NewGuid(), "image/png")));

        Assert.Equal(400, Edit(chat, 0, "x").Result.Status());
    }

    [Fact]
    public void Gifs_cannot_be_edited()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, Gif: new Gif("https://static.klipy.com/a.gif", 200, 100)));

        var (result, appended, _) = Edit(chat, 0, "x");

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Deleted_gifs_cannot_be_edited()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, Gif: new Gif("https://static.klipy.com/a.gif", 200, 100)));
        chat.Apply(new GifDeleted(0));

        var (result, appended, _) = Edit(chat, 0, "x");

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Deleted_attachments_cannot_be_edited()
    {
        var chat = Fakes.Chat(me, friend);
        var attachment = new Attachment(Guid.NewGuid(), "image/png");
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, attachment));
        chat.Apply(new AttachmentDeleted(attachment.Id));

        Assert.Equal(400, Edit(chat, 0, "x").Result.Status());
    }

    [Fact]
    public void Rejects_empty_text() => Assert.Equal(400, Edit(Fakes.Chat(me, friend).Send(me, "hi"), 0, " ").Result.Status());

    [Fact]
    public void Rejects_edits_after_the_window()
    {
        var chat = Fakes.Chat(me, friend).Send(me, "hi", DateTimeOffset.UtcNow - EditMessage.Window - TimeSpan.FromSeconds(1));

        var (result, appended, _) = Edit(chat, 0, "late");

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }
}
