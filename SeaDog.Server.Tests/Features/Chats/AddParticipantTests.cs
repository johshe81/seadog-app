using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Chats;

public class AddParticipantTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    (IResult Result, List<object> Appended, List<object> Outgoing) Add(Chat chat, User user, AddParticipant.Command? cmd = null)
    {
        var (stream, appended) = Fakes.Stream(chat, chat.Id);
        var (result, outgoing) = AddParticipant.Handle(cmd ?? new(chat.Epoch, Fakes.Shares([.. chat.Participants.Append(user.Id).Distinct()]), "title"), stream, user, Fakes.Principal(me));
        return (result, appended, outgoing);
    }

    [Fact]
    public void Adds_a_friend_with_a_new_key_and_notifies_everyone_including_them()
    {
        var newcomer = Fakes.User(friends: me);
        var keys = Fakes.Shares(me, friend, newcomer.Id);

        var (result, appended, outgoing) = Add(Fakes.Chat(me, friend), newcomer, new(0, keys, "title"));

        Assert.Equal(204, result.Status());
        Assert.Equal(new ParticipantAdded(newcomer.Id, keys, "title"), Assert.Single(appended));
        Assert.Equal([me, friend, newcomer.Id], Assert.Single(outgoing.OfType<ChatChanged>()).Participants);
    }

    [Fact]
    public void A_missing_title_means_none()
    {
        var newcomer = Fakes.User(friends: me);

        var (_, appended, _) = Add(Fakes.Chat(me, friend), newcomer, new(0, Fakes.Shares(me, newcomer.Id), null));

        Assert.Equal("", Assert.IsType<ParticipantAdded>(Assert.Single(appended)).Title);
    }

    [Fact]
    public void Rejects_an_old_epoch()
    {
        var newcomer = Fakes.User(friends: me);
        var chat = Fakes.Chat(me, friend).Join(Guid.NewGuid());

        var (result, appended, _) = Add(chat, newcomer, new(0, Fakes.Shares(me, newcomer.Id), ""));

        Assert.Equal(409, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void The_key_must_reach_the_newcomer()
    {
        var (result, appended, _) = Add(Fakes.Chat(me, friend), Fakes.User(friends: me), new(0, Fakes.Shares(me, friend), ""));

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Rejects_titles_that_are_too_long()
    {
        var newcomer = Fakes.User(friends: me);
        Assert.Equal(400, Add(Fakes.Chat(me, friend), newcomer, new(0, Fakes.Shares(me, newcomer.Id), new string('x', Chat.MaxEncryptedTitleLength + 1))).Result.Status());
    }

    [Fact]
    public void Only_friends_can_be_added()
    {
        var (result, appended, _) = Add(Fakes.Chat(me, friend), Fakes.User());

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Existing_participants_conflict()
    {
        var existing = Fakes.User(friends: me);
        Assert.Equal(409, Add(Fakes.Chat(me, existing.Id), existing).Result.Status());
    }

    [Fact]
    public void Rejects_non_participants() => Assert.Equal(403, Add(Fakes.Chat(friend), Fakes.User(friends: me)).Result.Status());
}
