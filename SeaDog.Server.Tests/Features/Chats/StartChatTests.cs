using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class StartChatTests
{
    readonly Guid friend = Guid.NewGuid();

    [Fact]
    public void Starts_a_chat_with_a_friend_and_their_key_shares()
    {
        var me = Fakes.User(friends: friend);
        var session = Fakes.Session();
        var keys = Fakes.Shares(me.Id, friend);

        var (result, outgoing) = StartChat.Handle(new(friend, keys), me, Fakes.Principal(me.Id), session);

        Assert.Equal(201, result.Status());
        var args = Fakes.CallArgs(session.Events, "StartStream");
        var started = Assert.IsType<ChatStarted>(Assert.Single((object[])args[1]!));
        Assert.Equal(args[0], started.ChatId);
        Assert.Equal([me.Id, friend], started.Participants);
        Assert.Same(keys, started.Keys);
        Assert.Equal(started.ChatId, Assert.Single(outgoing.OfType<ChatChanged>()).ChatId);
    }

    [Fact]
    public void Starts_a_chat_with_only_yourself()
    {
        var me = Fakes.User();
        var session = Fakes.Session();

        var (result, _) = StartChat.Handle(new(me.Id, Fakes.Shares(me.Id)), me, Fakes.Principal(me.Id), session);

        Assert.Equal(201, result.Status());
        var started = Assert.IsType<ChatStarted>(Assert.Single((object[])Fakes.CallArgs(session.Events, "StartStream")[1]!));
        Assert.Equal([me.Id], started.Participants);
    }

    [Fact]
    public void A_chat_with_yourself_needs_your_share()
    {
        var me = Fakes.User();
        var session = Fakes.Session();

        Assert.Equal(400, StartChat.Handle(new(me.Id, Fakes.Shares(me.Id, friend)), me, Fakes.Principal(me.Id), session).Item1.Status());
        Assert.Empty(session.Events.ReceivedCalls());
    }

    [Fact]
    public void Only_as_yourself()
    {
        var session = Fakes.Session();
        var me = Fakes.User(friends: friend);

        Assert.Equal(403, StartChat.Handle(new(friend, Fakes.Shares(me.Id, friend)), me, Fakes.Principal(Guid.NewGuid()), session).Item1.Status());
        Assert.Empty(session.Events.ReceivedCalls());
    }

    [Fact]
    public void Only_with_friends()
    {
        var me = Fakes.User();
        var stranger = Guid.NewGuid();
        Assert.Equal(400, StartChat.Handle(new(stranger, Fakes.Shares(me.Id, stranger)), me, Fakes.Principal(me.Id), Fakes.Session()).Item1.Status());
    }

    public static TheoryData<string> BadShares => ["missing", "one", "stranger", "blank"];

    [Theory]
    [MemberData(nameof(BadShares))]
    public void Needs_a_valid_share_for_both(string kind)
    {
        var me = Fakes.User(friends: friend);
        var keys = kind switch
        {
            "missing" => null,
            "one" => Fakes.Shares(me.Id),
            "stranger" => Fakes.Shares(me.Id, friend, Guid.NewGuid()),
            _ => new Dictionary<Guid, KeyShare> { [me.Id] = new("", "pk"), [friend] = new("sealed", "pk") },
        };
        var session = Fakes.Session();

        Assert.Equal(400, StartChat.Handle(new(friend, keys!), me, Fakes.Principal(me.Id), session).Item1.Status());
        Assert.Empty(session.Events.ReceivedCalls());
    }
}
