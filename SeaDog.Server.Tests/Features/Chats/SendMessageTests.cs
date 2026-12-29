using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Notifications;

namespace SeaDog.Server.Tests.Features.Chats;

public class SendMessageTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    (IResult Result, List<object> Appended, List<object> Outgoing) Send(Chat chat, SendMessage.Command cmd, Guid? sender = null)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = SendMessage.Handle(cmd, stream, Fakes.Principal(sender ?? me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Appends_the_ciphertext_and_pushes_to_the_others()
    {
        var chat = Fakes.Chat(me, friend).Join(Guid.NewGuid());

        var (result, appended, outgoing) = Send(chat, new("ciphertext", 1));

        Assert.Equal(new SendMessage.Response(0), result.Value<SendMessage.Response>());
        var sent = Assert.IsType<MessageSent>(Assert.Single(appended));
        Assert.Equal((me, "ciphertext", 1), (sent.SenderId, sent.Text, sent.Epoch));
        Assert.Contains(outgoing, m => m is ChatChanged c && c.ChatId == chat.Id);
        var push = Assert.Single(outgoing.OfType<PushRequested>());
        Assert.Equal([friend, chat.Participants[2]], push.Recipients);
        Assert.Equal(me, push.ActorId);
        Assert.False(push.Liked);
    }

    [Fact]
    public void Limits_the_length_of_the_text()
    {
        var chat = Fakes.Chat(me, friend);
        Assert.Single(Send(chat, new(new string('x', Chat.MaxEncryptedTextLength), 0)).Appended);

        var (result, appended, _) = Send(chat, new(new string('x', Chat.MaxEncryptedTextLength + 1), 0));
        Assert.Equal((400, "Message is too long."), (result.Status(), result.Detail()));
        Assert.Empty(appended);
    }

    [Fact]
    public void Pushes_to_no_one_in_a_chat_with_yourself()
    {
        var (result, _, outgoing) = Send(Fakes.Chat(me), new("ciphertext", 0));

        Assert.Equal(new SendMessage.Response(0), result.Value<SendMessage.Response>());
        Assert.Empty(Assert.Single(outgoing.OfType<PushRequested>()).Recipients);
    }

    [Fact]
    public void Rejects_an_old_epoch()
    {
        var (result, appended, outgoing) = Send(Fakes.Chat(me, friend).Join(Guid.NewGuid()), new("ciphertext", 0));

        Assert.Equal(409, result.Status());
        Assert.Equal(Chat.Changed, result.Detail());
        Assert.Empty(appended);
        Assert.Empty(outgoing);
    }

    [Fact]
    public void Rejects_non_participants()
    {
        var (result, appended, outgoing) = Send(Fakes.Chat(friend), new("ciphertext", 0));

        Assert.Equal(403, result.Status());
        Assert.Empty(appended);
        Assert.Empty(outgoing);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void Rejects_empty_text(string? text)
    {
        var (result, appended, _) = Send(Fakes.Chat(me, friend), new(text!, 0));

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }
}

public class SendMessagePreviewTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    (IResult Result, List<object> Appended) Send(LinkPreview? preview)
    {
        var chat = Fakes.Chat(me, friend);
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, _) = SendMessage.Handle(new("ciphertext", 0, preview), stream, Fakes.Principal(me));
        return (result, appended);
    }

    [Fact]
    public void Keeps_the_encrypted_link_preview()
    {
        var preview = new LinkPreview("encrypted title", Guid.NewGuid());

        Assert.Equal(preview, Assert.IsType<MessageSent>(Assert.Single(Send(preview).Appended)).Preview);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public void An_empty_preview_is_stored_as_none(string? title) =>
        Assert.Null(Assert.IsType<MessageSent>(Assert.Single(Send(new LinkPreview(title, null)).Appended)).Preview);

    [Fact]
    public void An_image_without_a_title_is_kept()
    {
        var id = Guid.NewGuid();

        Assert.Equal(new LinkPreview(null, id), Assert.IsType<MessageSent>(Assert.Single(Send(new LinkPreview("", id)).Appended)).Preview);
    }

    [Fact]
    public void Rejects_a_title_that_is_too_long()
    {
        var (result, appended) = Send(new LinkPreview(new string('x', LinkPreview.MaxEncryptedTitleLength + 1), null));

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }
}
