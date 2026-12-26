using System.Security.Claims;
using Amazon.S3;
using Amazon.S3.Model;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class UploadLinkImage
{
    // Clients shrink preview images to a small JPEG before encrypting them.
    public const long MaxBytes = 512 * 1024;

    public record Response(Guid Id);

    // The image is encrypted by the client with the key of epoch; the returned id goes in the message's LinkPreview.
    [Authorize]
    [WolverinePost("/api/chats/{chatId}/link-images")]
    public static async Task<(IResult, OutgoingMessages)> Handle(IFormFile file, int? epoch, [ReadAggregate("chatId")] Chat chat, ClaimsPrincipal principal, IAmazonS3 storage,
        Storage options, TimeProvider time, CancellationToken ct)
    {
        if (!chat.Participants.Contains(principal.UserId())) return (Results.Problem("Not a participant.", statusCode: 403), []);
        if (file is not { Length: > 0 }) return (Results.Problem("Image is empty.", statusCode: 400), []);
        if (file.Length > MaxBytes + SendAttachment.Overhead) return (Results.Problem($"Image is larger than {MaxBytes / 1024} KB.", statusCode: 413), []);
        if (!string.Equals(file.ContentType, "image/jpeg", StringComparison.OrdinalIgnoreCase)) return (Results.Problem("Link images must be JPEG.", statusCode: 415), []);
        if (epoch != chat.Epoch) return (Results.Problem(Chat.Changed, statusCode: 409), []);

        var id = Guid.NewGuid();
        await using var body = file.OpenReadStream();
        await storage.PutObjectAsync(new PutObjectRequest
        {
            BucketName = options.Bucket,
            Key = Attachment.Key(chat.Id, id),
            InputStream = body,
            ContentType = "application/octet-stream",
            DisablePayloadSigning = true,
            DisableDefaultChecksumValidation = true,
        }, ct);
        var outgoing = new OutgoingMessages();
        outgoing.Schedule(new LinkImageCheckDue(chat.Id, id), time.GetUtcNow() + UnsentLinkImageHandler.Delay);
        return (Results.Ok(new Response(id)), outgoing);
    }
}
