using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Chats;

public class ListChatsTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();
    static readonly DateTimeOffset T0 = new(2026, 1, 1, 12, 0, 0, TimeSpan.Zero);
    static readonly Dictionary<Guid, User> NoUsers = [];

    [Fact]
    public void Unread_when_someone_else_sent_after_the_last_read()
    {
        var chat = Fakes.Chat(me, friend).Send(friend, "hi", T0.AddMinutes(1));

        var summary = ListChats.Summarize(chat, me, T0, NoUsers);

        Assert.True(summary.Unread);
        Assert.Equal(T0.AddMinutes(1), summary.LastMessageAt);
        Assert.Equal([me, friend], summary.Participants);
    }

    [Fact]
    public void Read_when_nothing_arrived_since() =>
        Assert.False(ListChats.Summarize(Fakes.Chat(me, friend).Send(friend, "hi", T0), me, T0.AddMinutes(1), NoUsers).Unread);

    [Fact]
    public void Own_messages_are_never_unread() =>
        Assert.False(ListChats.Summarize(Fakes.Chat(me, friend).Send(me, "hi", T0.AddMinutes(1)), me, T0, NoUsers).Unread);

    [Fact]
    public void Ignores_messages_from_before_joining()
    {
        var newcomer = Guid.NewGuid();
        var chat = Fakes.Chat(me, friend).Send(friend, "hi", T0);
        chat.Join(newcomer);

        var summary = ListChats.Summarize(chat, newcomer, DateTimeOffset.MinValue, NoUsers);

        Assert.False(summary.Unread);
        Assert.Null(summary.LastMessageAt);
        Assert.Null(summary.FirstText);
    }

    [Fact]
    public void Lists_members_in_participant_order_as_the_caller_sees_them()
    {
        var mine = Fakes.User("me@x.y");
        var theirs = Fakes.User("friend@x.y", "Friend");
        var photo = Guid.NewGuid();
        mine.Apply(new FriendAvatarSet(theirs.Id, photo));
        var chat = Fakes.Chat(theirs.Id, mine.Id);

        var summary = ListChats.Summarize(chat, mine.Id, T0, new Dictionary<Guid, User> { [mine.Id] = mine, [theirs.Id] = theirs });

        Assert.Equal([theirs.Id, mine.Id], summary.Members.Select(m => m.Id));
        Assert.Equal(photo, summary.Members[0].CustomAvatarId);
    }

    [Fact]
    public void Leaves_out_deleted_members()
    {
        var mine = Fakes.User("me@x.y");
        var chat = Fakes.Chat(mine.Id, friend);

        var summary = ListChats.Summarize(chat, mine.Id, T0, new Dictionary<Guid, User> { [mine.Id] = mine });

        Assert.Equal([mine.Id], summary.Members.Select(m => m.Id));
    }

    [Fact]
    public void Carries_the_title_and_first_text_with_only_their_keys()
    {
        var chat = Fakes.Chat(me, friend).Send(friend, "first", T0);
        chat.Apply(new ChatRekeyed(Fakes.Shares(me, friend), ""));
        chat.Apply(new ChatRekeyed(Fakes.Shares(me, friend), ""));
        chat.Apply(new ChatRenamed(me, "Trip", 2));

        var summary = ListChats.Summarize(chat, me, T0, NoUsers);

        Assert.Equal(new EncryptedText("Trip", 2), summary.Title);
        Assert.Equal(new EncryptedText("first", 0), summary.FirstText);
        Assert.Equal([0, 2], summary.Keys.Keys.Order());
        Assert.Equal($"sealed-for-{me}", summary.Keys[0]);
    }

    [Fact]
    public void Sends_no_keys_for_a_chat_without_title_or_text() =>
        Assert.Empty(ListChats.Summarize(Fakes.Chat(me, friend), me, T0, NoUsers).Keys);
}
