using System.Security.Claims;
using Amazon.S3;
using Amazon.S3.Model;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Notifications;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Chats;

public static class SendAttachment
{
    public const long MaxBytes = 25 * 1024 * 1024;

    // Browsers disagree on mp3/wav types; store one canonical type per format. Clients turn decrypted files into blob URLs on
    // the app's own origin, so nothing that runs script there is allowed: no HTML, and no SVG (an image opened in its own tab
    // is a document). Clients flatten SVGs to JPEG before sending.
    static readonly Dictionary<string, string> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        ["image/jpeg"] = "image/jpeg",
        ["image/png"] = "image/png",
        ["image/webp"] = "image/webp",
        ["image/gif"] = "image/gif",
        ["audio/mpeg"] = "audio/mpeg",
        ["audio/mp3"] = "audio/mpeg",
        ["audio/wav"] = "audio/wav",
        ["audio/wave"] = "audio/wav",
        ["audio/x-wav"] = "audio/wav",
        ["audio/vnd.wave"] = "audio/wav",
        ["application/pdf"] = "application/pdf",
        ["application/msword"] = "application/msword",
        ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ["application/vnd.ms-excel"] = "application/vnd.ms-excel",
        ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ["application/vnd.ms-powerpoint"] = "application/vnd.ms-powerpoint",
        ["application/vnd.openxmlformats-officedocument.presentationml.presentation"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ["application/json"] = "application/json",
        ["text/json"] = "application/json",
        ["application/xml"] = "application/xml",
        ["text/xml"] = "application/xml",
        ["text/csv"] = "text/csv",
        ["application/csv"] = "text/csv",
        ["text/plain"] = "text/plain",
        ["application/zip"] = "application/zip",
        ["application/x-zip-compressed"] = "application/zip",
        ["application/x-zip"] = "application/zip",
        ["application/vnd.rar"] = "application/vnd.rar",
        ["application/x-rar-compressed"] = "application/vnd.rar",
        ["application/x-rar"] = "application/vnd.rar",
        ["application/x-7z-compressed"] = "application/x-7z-compressed",
        ["application/x-tar"] = "application/x-tar",
        ["application/gzip"] = "application/gzip",
        ["application/x-gzip"] = "application/gzip",
        ["application/vnd.android.package-archive"] = "application/vnd.android.package-archive",
        ["application/java-archive"] = "application/java-archive",
        ["application/x-java-archive"] = "application/java-archive",
    };

    // AES-GCM adds a 12-byte nonce and a 16-byte tag to the client's ciphertext.
    public const int Overhead = 28;
    public const int MaxEncryptedNameLength = 1000;

    // The file is encrypted by the client with the key of epoch; its part's Content-Type is the original file's, and name is the
    // encrypted file name. Images also send their width and height, and files sent together the same client-made group. These
    // ride in the query string since the body is the file.
    [Authorize]
    [WolverinePost("/api/chats/{chatId}/attachments")]
    public static async Task<(IResult, OutgoingMessages)> Handle(IFormFile file, int? epoch, string? name, int? width, int? height, Guid? group, [WriteAggregate("chatId")] IEventStream<Chat> chat, ClaimsPrincipal principal, IAmazonS3 storage, Storage options, HttpContext context, CancellationToken ct)
    {
        var senderId = principal.UserId();
        if (!chat.Aggregate!.Participants.Contains(senderId)) return (Results.Problem("Not a participant.", statusCode: 403), []);
        if (file is not { Length: > 0 }) return (Results.Problem("File is empty.", statusCode: 400), []);
        if (file.Length > MaxBytes + Overhead) return (Results.Problem($"File is larger than {MaxBytes / 1024 / 1024} MB.", statusCode: 413), []);
        if (!Allowed.TryGetValue(file.ContentType, out var contentType)) return (Results.Problem("Only images (JPEG, PNG, WebP, GIF), MP3/WAV audio, PDFs, CSV, text, JSON, XML, Word, Excel or PowerPoint files and archives (ZIP, RAR, 7z, TAR, GZ, APK, JAR) can be sent.", statusCode: 415), []);
        if (name?.Length > MaxEncryptedNameLength) return (Results.Problem("File name is too long.", statusCode: 400), []);
        if (epoch != chat.Aggregate.Epoch) return (Results.Problem(Chat.Changed, statusCode: 409), []);

        var chatId = chat.Aggregate.Id;
        var sized = contentType.StartsWith("image/") && width > 0 && height > 0;
        var attachment = new Attachment(Guid.NewGuid(), contentType, string.IsNullOrEmpty(name) ? null : name, sized ? width : null, sized ? height : null, group == Guid.Empty ? null : group);
        // In its own scope, so it's kept even when this message isn't saved (two sends at once), which is when the file is unused.
        await using (var scope = context.RequestServices.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<IMessageBus>().ScheduleAsync(new LinkImageCheckDue(chatId, attachment.Id), UnsentLinkImageHandler.Delay);
        await using var body = file.OpenReadStream();
        await storage.PutObjectAsync(new PutObjectRequest
        {
            BucketName = options.Bucket,
            Key = Attachment.Key(chatId, attachment.Id),
            InputStream = body,
            ContentType = "application/octet-stream",
            DisablePayloadSigning = true,
            DisableDefaultChecksumValidation = true,
        }, ct);

        chat.AppendOne(new MessageSent(senderId, "", DateTimeOffset.UtcNow, chat.Aggregate.Epoch, attachment));
        return (Results.NoContent(), [new ChatChanged(chatId, chat.Aggregate.Participants), PushRequested.ToOthers(chat.Aggregate, senderId)]);
    }
}
