using Amazon.S3;
using SeaDog.Server.Common;

namespace SeaDog.Server.Tests.Common;

public class StoredFilesTests
{
    [Fact]
    public async Task Deletes_an_unused_file_from_the_bucket()
    {
        var s3 = Substitute.For<IAmazonS3>();

        await StoredFileUnusedHandler.Handle(new StoredFileUnused("avatars/u/a"), s3, new Storage { Bucket = "bucket" }, default);

        await s3.Received(1).DeleteObjectAsync("bucket", "avatars/u/a", Arg.Any<CancellationToken>());
    }
}
