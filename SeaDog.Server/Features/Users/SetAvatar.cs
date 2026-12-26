using System.Security.Claims;
using Amazon.S3;
using Amazon.S3.Model;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Users;

public static class SetAvatar
{
    public const long MaxBytes = 1024 * 1024;
    static readonly HashSet<string> Allowed = new(StringComparer.OrdinalIgnoreCase) { "image/jpeg", "image/png", "image/webp" };

    public static string Key(Guid userId, Guid avatarId) => $"avatars/{userId}/{avatarId}";

    [Authorize]
    [WolverinePost("/api/users/me/avatar")]
    public static async Task<(IResult, OutgoingMessages)> Handle(IFormFile file, ClaimsPrincipal principal, IDocumentSession session, IAmazonS3 storage, Storage options, CancellationToken ct)
    {
        var id = principal.UserId();
        if (await session.LoadAsync<User>(id, ct) is not { } user) return (Results.Problem("User not found.", statusCode: 401), []);
        if (Invalid(file) is { } invalid) return (invalid, []);

        var avatarId = Guid.NewGuid();
        await Upload(file, Key(id, avatarId), storage, options, ct);
        var previous = user.AvatarId;
        user.Apply(new AvatarSet(avatarId));
        session.Save(user);
        return (Results.Ok(new { avatarId }), previous is { } old ? [new StoredFileUnused(Key(id, old))] : []);
    }

    public static IResult? Invalid(IFormFile? file) =>
        file is not { Length: > 0 } ? Results.Problem("File is empty.", statusCode: 400)
        : file.Length > MaxBytes ? Results.Problem("Avatar is larger than 1 MB.", statusCode: 413)
        : !Allowed.Contains(file.ContentType) ? Results.Problem("Avatar must be a JPEG, PNG or WebP image.", statusCode: 415)
        : null;

    public static async Task Upload(IFormFile file, string key, IAmazonS3 storage, Storage options, CancellationToken ct)
    {
        await using var body = file.OpenReadStream();
        await storage.PutObjectAsync(new PutObjectRequest
        {
            BucketName = options.Bucket,
            Key = key,
            InputStream = body,
            ContentType = file.ContentType.ToLowerInvariant(),
            DisablePayloadSigning = true,
            DisableDefaultChecksumValidation = true,
        }, ct);
    }
}
