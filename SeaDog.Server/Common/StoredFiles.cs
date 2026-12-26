using Amazon.S3;

namespace SeaDog.Server.Common;

// Sent by a change that stops referencing a stored file. It only goes out once that change commits, so a failed save never
// leaves a reference to a deleted file.
public record StoredFileUnused(string Key);

public static class StoredFileUnusedHandler
{
    public static Task Handle(StoredFileUnused msg, IAmazonS3 storage, Storage options, CancellationToken ct) =>
        storage.DeleteObjectAsync(options.Bucket, msg.Key, ct);
}
