using Marten;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Chats;

namespace SeaDog.Server.Tests.Features.Chats;

public class UnsentLinkImageHandlerTests
{
    readonly IQuerySession session = Substitute.For<IQuerySession>();
    readonly Guid me = Guid.NewGuid(), friend = Guid.NewGuid(), image = Guid.NewGuid();

    async Task<List<object>> Check(Chat? chat, Guid chatId)
    {
        session.LoadAsync<Chat>(chatId, Arg.Any<CancellationToken>()).Returns(chat);
        return [.. await UnsentLinkImageHandler.Handle(new LinkImageCheckDue(chatId, image), session, default)];
    }

    [Fact]
    public async Task Keeps_an_image_a_message_shows()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "a link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("a", image)));

        Assert.Empty(await Check(chat, chat.Id));
    }

    [Fact]
    public async Task Keeps_a_file_sent_as_an_attachment()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "", DateTimeOffset.UtcNow, 0, new Attachment(image, "image/png")));

        Assert.Empty(await Check(chat, chat.Id));
    }

    [Fact]
    public async Task Deletes_an_image_no_message_shows()
    {
        var chat = Fakes.Chat(me, friend).Send(me, "no preview");
        chat.Apply(new MessageSent(me, "another link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("b", Guid.NewGuid())));

        Assert.Equal([new StoredFileUnused(Attachment.Key(chat.Id, image))], await Check(chat, chat.Id));
    }

    [Fact]
    public async Task Deletes_an_image_whose_message_was_edited_to_another_one()
    {
        var chat = Fakes.Chat(me, friend);
        chat.Apply(new MessageSent(me, "a link", DateTimeOffset.UtcNow, 0, Preview: new LinkPreview("a", image)));
        chat.Apply(new MessageEdited(0, "no link", DateTimeOffset.UtcNow));

        Assert.Single(await Check(chat, chat.Id));
    }

    [Fact]
    public async Task Deletes_an_image_of_a_chat_that_is_gone()
    {
        var chatId = Guid.NewGuid();
        Assert.Equal([new StoredFileUnused(Attachment.Key(chatId, image))], await Check(null, chatId));
    }
}
