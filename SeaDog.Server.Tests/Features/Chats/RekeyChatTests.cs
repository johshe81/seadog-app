using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class RekeyChatTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    (IResult Result, List<object> Appended, List<object> Outgoing) Rekey(Chat chat, RekeyChat.Command cmd, Guid? caller = null)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = RekeyChat.Handle(cmd, stream, Fakes.Principal(caller ?? me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Starts_a_new_epoch_with_the_new_shares_and_title()
    {
        var chat = Fakes.Chat(me, friend);
        var keys = Fakes.Shares(me, friend);

        var (result, appended, outgoing) = Rekey(chat, new(0, keys, "title"));

        Assert.Equal(204, result.Status());
        var rekeyed = Assert.IsType<ChatRekeyed>(Assert.Single(appended));
        Assert.Equal(new ChatRekeyed(keys, "title"), rekeyed);
        Assert.Single(outgoing.OfType<ChatChanged>());

        chat.Apply(rekeyed);
        Assert.Equal((1, "title", 1), (chat.Epoch, chat.Title, chat.TitleEpoch));
        Assert.Same(keys, chat.Keys[1]);
    }

    [Fact]
    public void A_concurrent_rekey_conflicts()
    {
        var (result, appended, _) = Rekey(Fakes.Chat(me, friend).Join(Guid.NewGuid()), new(0, Fakes.Shares(me, friend), ""));

        Assert.Equal(409, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Shares_may_skip_others_but_not_the_caller()
    {
        Assert.Equal(204, Rekey(Fakes.Chat(me, friend), new(0, Fakes.Shares(me), null)).Result.Status());
        Assert.Equal(400, Rekey(Fakes.Chat(me, friend), new(0, Fakes.Shares(friend), null)).Result.Status());
    }

    [Fact]
    public void Shares_only_go_to_participants() =>
        Assert.Equal(400, Rekey(Fakes.Chat(me, friend), new(0, Fakes.Shares(me, Guid.NewGuid()), null)).Result.Status());

    [Fact]
    public void Rejects_titles_that_are_too_long() =>
        Assert.Equal(400, Rekey(Fakes.Chat(me, friend), new(0, Fakes.Shares(me), new string('x', Chat.MaxEncryptedTitleLength + 1))).Result.Status());

    [Fact]
    public void Rejects_non_participants() => Assert.Equal(403, Rekey(Fakes.Chat(friend), new(0, Fakes.Shares(friend), null)).Result.Status());
}
