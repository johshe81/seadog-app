using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class RenameChatTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    (IResult Result, List<object> Appended, List<object> Outgoing) Rename(Chat chat, RenameChat.Command cmd)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = RenameChat.Handle(cmd, stream, Fakes.Principal(me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Stores_the_encrypted_title_with_its_epoch()
    {
        var (result, appended, outgoing) = Rename(Fakes.Chat(me, friend).Join(Guid.NewGuid()), new("ciphertext", 1));

        Assert.Equal(204, result.Status());
        Assert.Equal(new ChatRenamed(me, "ciphertext", 1), Assert.Single(appended));
        Assert.Single(outgoing.OfType<ChatChanged>());
    }

    [Fact]
    public void A_missing_title_resets_to_the_default() =>
        Assert.Equal("", Assert.IsType<ChatRenamed>(Assert.Single(Rename(Fakes.Chat(me, friend), new(null, 0)).Appended)).Title);

    [Fact]
    public void Rejects_an_old_epoch()
    {
        var (result, appended, _) = Rename(Fakes.Chat(me, friend).Join(Guid.NewGuid()), new("ciphertext", 0));

        Assert.Equal(409, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Rejects_titles_that_are_too_long()
    {
        var (result, appended, _) = Rename(Fakes.Chat(me, friend), new(new string('x', Chat.MaxEncryptedTitleLength + 1), 0));

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Rejects_non_participants() => Assert.Equal(403, Rename(Fakes.Chat(friend), new("x", 0)).Result.Status());
}
