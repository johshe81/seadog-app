using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class ChatTests
{
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid();

    [Fact]
    public void Starting_stores_the_first_epochs_shares()
    {
        var keys = Fakes.Shares(me, friend);
        var chat = Chat.Create(new ChatStarted(Guid.NewGuid(), [me, friend], keys));

        Assert.Equal(0, chat.Epoch);
        Assert.Same(keys, chat.Keys[0]);
    }

    [Fact]
    public void Adding_a_participant_starts_an_epoch_with_its_shares_and_title_and_hides_earlier_messages()
    {
        var chat = Fakes.Chat(me, friend).Send(me, "before");
        chat.Apply(new ChatRenamed(me, "old title", 0));
        var newcomer = Guid.NewGuid();
        var keys = Fakes.Shares(me, friend, newcomer);

        chat.Apply(new ParticipantAdded(newcomer, keys, "new title"));

        Assert.Equal([me, friend, newcomer], chat.Participants);
        Assert.Equal(1, chat.Epoch);
        Assert.Same(keys, chat.Keys[1]);
        Assert.Equal(("new title", 1), (chat.Title, chat.TitleEpoch));
        Assert.Equal(1, chat.FirstVisibleMessage(newcomer));
        Assert.Equal(0, chat.FirstVisibleMessage(me));
    }

    [Fact]
    public void Renaming_records_the_titles_epoch()
    {
        var chat = Fakes.Chat(me, friend).Join(Guid.NewGuid());

        chat.Apply(new ChatRenamed(me, "Trip", 1));

        Assert.Equal(("Trip", 1), (chat.Title, chat.TitleEpoch));
    }

    [Fact]
    public void Likes_and_unlikes_by_index()
    {
        var chat = Fakes.Chat(me, friend).Send(me, "hi");

        chat.Apply(new MessageLiked(0, friend));
        Assert.Equal([friend], chat.Messages[0].LikedBy);

        chat.Apply(new MessageUnliked(0, friend));
        Assert.Empty(chat.Messages[0].LikedBy);
    }

    [Fact]
    public void Editing_replaces_text_and_records_the_time()
    {
        var chat = Fakes.Chat(me, friend).Send(me, "hi");
        var at = DateTimeOffset.UtcNow;

        chat.Apply(new MessageEdited(0, "edited", at));

        Assert.Equal("edited", chat.Messages[0].Text);
        Assert.Equal(at, chat.Messages[0].EditedAt);
    }

    [Fact]
    public void Deleting_an_attachment_keeps_the_message_slot()
    {
        var chat = Fakes.Chat(me, friend);
        var attachment = new Attachment(Guid.NewGuid(), "image/png");
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, attachment));

        chat.Apply(new AttachmentDeleted(attachment.Id));

        Assert.Single(chat.Messages);
        Assert.Null(chat.Messages[0].Attachment);
    }

    [Fact]
    public void Deleting_a_gif_keeps_the_message_slot()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, Gif: new Gif("url", 200, 100)));
        chat.Send(friend, "nice");

        chat.Apply(new GifDeleted(0));

        Assert.Equal(2, chat.Messages.Count);
        Assert.Null(chat.Messages[0].Gif);
        Assert.Equal(me, chat.Messages[0].SenderId);
        Assert.Equal("nice", chat.Messages[1].Text);
    }

    [Fact]
    public void Attachment_key_is_scoped_to_the_chat()
    {
        Guid chatId = Guid.NewGuid(), id = Guid.NewGuid();
        Assert.Equal($"chats/{chatId}/{id}", Attachment.Key(chatId, id));
    }

    [Fact]
    public void Shares_are_valid_for_participants_and_must_include_the_required()
    {
        Guid[] participants = [me, friend];

        Assert.True(Chat.SharesAreValid(Fakes.Shares(me, friend), participants, me, friend));
        Assert.True(Chat.SharesAreValid(Fakes.Shares(me), participants, me));
        Assert.False(Chat.SharesAreValid(Fakes.Shares(me), participants, me, friend));
        Assert.False(Chat.SharesAreValid(Fakes.Shares(me, Guid.NewGuid()), participants, me));
        Assert.False(Chat.SharesAreValid(null, participants, me));
        Assert.False(Chat.SharesAreValid(new() { [me] = new("sealed", "") }, participants, me));
        Assert.False(Chat.SharesAreValid(new() { [me] = new(new string('x', SeaDog.Server.Features.Users.Keys.MaxLength + 1), "pk") }, participants, me));
    }
}
