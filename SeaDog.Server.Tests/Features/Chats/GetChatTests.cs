using Marten;
using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Chats;

public class GetChatTests
{
    readonly IQuerySession session = Substitute.For<IQuerySession>();

    async Task<GetChat.Response> Get(Chat chat, User caller, int? from = null, params User[] users)
    {
        session.LoadManyAsync<User>(Arg.Any<Guid[]>()).Returns(users.Length == 0 ? [caller] : users);
        return (await GetChat.Handle(chat, Fakes.Principal(caller.Id), session, from)).Value<GetChat.Response>();
    }

    [Fact]
    public async Task Returns_visible_messages_their_keys_and_members_in_participant_order()
    {
        var me = Fakes.User("me@x.y", "Me").WithKeys();
        var friend = Fakes.User("friend@x.y", "Friend").WithKeys();
        var newcomer = Fakes.User("new@x.y").WithKeys();
        var chat = Fakes.Chat(me.Id, friend.Id).Send(me.Id, "before").Join(newcomer.Id).Send(friend.Id, "after");

        var response = await Get(chat, newcomer, null, newcomer, friend, me);

        Assert.Equal(1, response.FirstMessageIndex);
        var message = Assert.Single(response.Messages);
        Assert.Equal(("after", 1), (message.Text, message.Epoch));
        Assert.Equal([me.Id, friend.Id, newcomer.Id], response.Members.Select(m => m.Id));
        Assert.Equal($"pk-{me.Id}", response.Members[0].PublicKey);
        Assert.Equal(1, response.Epoch);
        Assert.Equal(new Dictionary<int, string> { [1] = $"sealed-for-{newcomer.Id}" }, response.Keys);
        Assert.Equal(new EncryptedText("after", 1), response.FirstText);
        Assert.Null(response.Title);
        Assert.False(response.NeedsNewKey);
    }

    [Fact]
    public async Task Old_members_get_every_epochs_key()
    {
        var me = Fakes.User("me@x.y");
        var chat = Fakes.Chat(me.Id, Guid.NewGuid()).Join(Guid.NewGuid());

        Assert.Equal([0, 1], (await Get(chat, me)).Keys.Keys);
    }

    [Fact]
    public async Task Returns_the_custom_title_and_the_first_text_message()
    {
        var me = Fakes.User("me@x.y");
        var chat = Fakes.Chat(me.Id);
        chat.Apply(new MessageSent(me.Id, "", DateTimeOffset.UtcNow, 0, new Attachment(Guid.NewGuid(), "image/png")));
        chat.Send(me.Id, "first").Send(me.Id, "second");
        chat.Apply(new ChatRenamed(me.Id, "Trip", 0));

        var response = await Get(chat, me);

        Assert.Equal(new EncryptedText("Trip", 0), response.Title);
        Assert.Equal(new EncryptedText("first", 0), response.FirstText);
    }

    [Fact]
    public async Task Needs_a_new_key_when_someones_public_key_changed()
    {
        var me = Fakes.User("me@x.y").WithKeys();
        var friend = Fakes.User("friend@x.y").WithKeys();
        var chat = Fakes.Chat(me.Id, friend.Id);
        friend.Apply(new KeysSet("new-public-key", "w", "rw", "rh"));

        Assert.True((await Get(chat, me, null, me, friend)).NeedsNewKey);
    }

    [Fact]
    public async Task Needs_a_new_key_when_someone_has_no_share()
    {
        var me = Fakes.User("me@x.y").WithKeys();
        var friend = Fakes.User("friend@x.y").WithKeys();
        var chat = Chat.Create(new ChatStarted(Guid.NewGuid(), [me.Id, friend.Id], Fakes.Shares(me.Id)));

        Assert.True((await Get(chat, me, null, me, friend)).NeedsNewKey);
    }

    [Fact]
    public async Task Members_without_keys_need_no_share()
    {
        var me = Fakes.User("me@x.y").WithKeys();
        var chat = Chat.Create(new ChatStarted(Guid.NewGuid(), [me.Id, Guid.NewGuid()], Fakes.Shares(me.Id)));

        Assert.False((await Get(chat, me, null, me, Fakes.User("old@x.y"))).NeedsNewKey);
    }

    [Fact]
    public async Task Returns_the_last_page_by_default()
    {
        var me = Fakes.User("me@x.y");
        var chat = Fakes.Chat(me.Id);
        for (var i = 0; i < 25; i++) chat.Send(me.Id, $"m{i}");

        var response = await Get(chat, me);

        Assert.Equal(5, response.FirstMessageIndex);
        Assert.True(response.HasOlder);
        Assert.Equal(GetChat.PageSize, response.Messages.Count);
        Assert.Equal("m24", response.Messages[^1].Text);
    }

    [Fact]
    public async Task Returns_messages_from_the_requested_index()
    {
        var me = Fakes.User("me@x.y");
        var chat = Fakes.Chat(me.Id);
        for (var i = 0; i < 25; i++) chat.Send(me.Id, $"m{i}");

        var response = await Get(chat, me, from: 0);

        Assert.Equal(0, response.FirstMessageIndex);
        Assert.False(response.HasOlder);
        Assert.Equal(25, response.Messages.Count);
    }

    [Fact]
    public async Task Never_pages_before_the_callers_join()
    {
        var me = Fakes.User("me@x.y");
        var newcomer = Fakes.User("new@x.y");
        var chat = Fakes.Chat(me.Id).Send(me.Id, "before").Send(me.Id, "also before").Join(newcomer.Id).Send(me.Id, "after");

        var response = await Get(chat, newcomer, 0, me, newcomer);

        Assert.Equal(2, response.FirstMessageIndex);
        Assert.False(response.HasOlder);
        Assert.Equal(["after"], response.Messages.Select(m => m.Text));
    }

    [Fact]
    public async Task Rejects_non_participants() =>
        Assert.Equal(403, (await GetChat.Handle(Fakes.Chat(Guid.NewGuid()), Fakes.Principal(Guid.NewGuid()), session)).Status());
}
