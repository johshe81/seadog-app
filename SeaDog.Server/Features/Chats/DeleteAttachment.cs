using System.Security.Claims;
using Amazon.S3;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class DeleteAttachment
{
    [Authorize]
    [WolverineDelete("/api/chats/{chatId}/attachments/{attachmentId}")]
    public static async Task<(IResult, OutgoingMessages)> Handle(Guid attachmentId, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal, IAmazonS3 storage, Storage options, CancellationToken ct)
    {
        var me = principal.UserId();
        var message = chat.Aggregate!.Messages.FirstOrDefault(m => m.Attachment?.Id == attachmentId);
        if (message is null) return (Results.NotFound(), []);
        if (message.SenderId != me) return (Results.Problem("You can only delete files you sent.", statusCode: 403), []);

        await storage.DeleteObjectAsync(options.Bucket, Attachment.Key(chat.Aggregate.Id, attachmentId), ct);
        chat.AppendOne(new AttachmentDeleted(attachmentId));
        return (Results.NoContent(), [new ChatChanged(chat.Aggregate.Id, chat.Aggregate.Participants)]);
    }
}
