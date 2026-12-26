using System.Net;
using System.Security.Claims;
using Amazon.S3;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Chats;

public static class GetAttachment
{
    // Serves the ciphertext as sent (a file or a link preview's image); the client decrypts it with the chat key of the message's epoch.
    [Authorize]
    [WolverineGet("/api/chats/{chatId}/attachments/{attachmentId}")]
    public static async Task<IResult> Handle(Guid attachmentId, [ReadAggregate("chatId")] Chat chat, ClaimsPrincipal principal, IAmazonS3 storage, Storage options, HttpResponse response, CancellationToken ct)
    {
        var me = principal.UserId();
        if (!chat.Participants.Contains(me)) return Results.Problem("Not a participant.", statusCode: 403);
        if (!chat.Messages.Skip(chat.FirstVisibleMessage(me)).Any(m => m.Attachment?.Id == attachmentId || m.Preview?.ImageId == attachmentId)) return Results.NotFound();

        byte[] stored;
        try
        {
            using var obj = await storage.GetObjectAsync(options.Bucket, Attachment.Key(chat.Id, attachmentId), ct);
            using var buffer = new MemoryStream();
            await obj.ResponseStream.CopyToAsync(buffer, ct);
            stored = buffer.ToArray();
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.NotFound)
        {
            return Results.NotFound();
        }

        // Ids are never reused, so the browser may keep the file forever.
        response.Headers.CacheControl = "private, max-age=31536000, immutable";
        response.Headers.XContentTypeOptions = "nosniff";
        return Results.File(stored, "application/octet-stream");
    }
}
