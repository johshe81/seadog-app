using SeaDog.Server.Common;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

// Scheduled by UploadLinkImage for well after a message can still be sent or edited to use the image.
public record LinkImageCheckDue(Guid ChatId, Guid ImageId);

// An uploaded link image that no message points at by then was never sent (or was edited away), so it's deleted.
public static class UnsentLinkImageHandler
{
    public static readonly TimeSpan Delay = TimeSpan.FromHours(1);

    public static async Task<OutgoingMessages> Handle(LinkImageCheckDue msg, IQuerySession session, CancellationToken ct)
    {
        var chat = await session.LoadAsync<Chat>(msg.ChatId, ct);
        if (chat?.Messages.Any(m => m.Preview?.ImageId == msg.ImageId) == true) return [];
        return [new StoredFileUnused(Attachment.Key(msg.ChatId, msg.ImageId))];
    }
}
