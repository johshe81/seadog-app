using SeaDog.Server.Common;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

// Scheduled by UploadLinkImage and SendAttachment for well after a message can still be sent or edited to use the file.
// ImageId is any stored file's; the names stay because scheduled ones are kept in Postgres by them.
public record LinkImageCheckDue(Guid ChatId, Guid ImageId);

// An uploaded file that no message points at by then was never sent (or was edited away), so it's deleted.
public static class UnsentLinkImageHandler
{
    public static readonly TimeSpan Delay = TimeSpan.FromHours(1);

    public static async Task<OutgoingMessages> Handle(LinkImageCheckDue msg, IQuerySession session, CancellationToken ct)
    {
        var chat = await session.LoadAsync<Chat>(msg.ChatId, ct);
        if (chat?.Messages.Any(m => m.Preview?.ImageId == msg.ImageId || m.Attachment?.Id == msg.ImageId) == true) return [];
        return [new StoredFileUnused(Attachment.Key(msg.ChatId, msg.ImageId))];
    }
}
