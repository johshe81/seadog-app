using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class DeleteAttachment
{
    [Authorize]
    [WolverineDelete("/api/chats/{chatId}/attachments/{attachmentId}")]
    public static (IResult, OutgoingMessages) Handle(Guid attachmentId, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal)
    {
        var me = principal.UserId();
        var aggregate = chat.Aggregate!;
        var index = aggregate.Messages.FindIndex(m => m.Attachment?.Id == attachmentId);
        if (index < 0) return (Results.NotFound(), []);
        if (aggregate.Messages[index].SenderId != me) return (Results.Problem("You can only delete files you sent.", statusCode: 403), []);

        chat.AppendOne(new AttachmentDeleted(attachmentId));
        var outgoing = new OutgoingMessages
        {
            new ChatChanged(aggregate.Id, aggregate.Participants),
            new StoredFileUnused(Attachment.Key(aggregate.Id, attachmentId)),
        };
        return (Results.NoContent(), outgoing);
    }
}
