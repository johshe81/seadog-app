using System.Net;
using Amazon.S3;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Users;

public static class GetAvatar
{
    [Authorize]
    [WolverineGet("/api/users/{userId}/avatars/{avatarId}")]
    public static async Task<IResult> Handle(Guid avatarId, [Wolverine.Persistence.Entity("userId")] User user, IAmazonS3 storage, Storage options, HttpResponse response, CancellationToken ct)
    {
        if (user.AvatarId != avatarId) return Results.NotFound();
        return await Serve(SetAvatar.Key(user.Id, avatarId), storage, options, response, ct);
    }

    public static async Task<IResult> Serve(string key, IAmazonS3 storage, Storage options, HttpResponse response, CancellationToken ct)
    {
        byte[] body;
        string contentType;
        try
        {
            using var obj = await storage.GetObjectAsync(options.Bucket, key, ct);
            using var buffer = new MemoryStream();
            await obj.ResponseStream.CopyToAsync(buffer, ct);
            (body, contentType) = (buffer.ToArray(), obj.Headers.ContentType);
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.NotFound)
        {
            return Results.NotFound();
        }

        // A new upload gets a new id, so the browser may keep this one forever.
        response.Headers.CacheControl = "private, max-age=31536000, immutable";
        response.Headers.XContentTypeOptions = "nosniff";
        return Results.File(body, contentType);
    }
}
