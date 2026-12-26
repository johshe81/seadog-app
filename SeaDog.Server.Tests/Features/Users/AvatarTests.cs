using System.Net;
using Amazon.S3;
using Amazon.S3.Model;
using Marten;
using Microsoft.AspNetCore.Http.HttpResults;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class SetAvatarTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly IAmazonS3 s3 = Substitute.For<IAmazonS3>();
    readonly Storage options = new() { Bucket = "bucket" };
    readonly User me = Fakes.User();

    public SetAvatarTests() => session.LoadAsync<User>(me.Id, Arg.Any<CancellationToken>()).Returns(me);

    static FormFile File(string contentType, long length) =>
        new(new MemoryStream(new byte[length]), 0, length, "file", "me.jpg") { Headers = new HeaderDictionary(), ContentType = contentType };

    List<object> outgoing = [];

    async Task<IResult> Set(IFormFile file, Guid? userId = null)
    {
        var (result, messages) = await SetAvatar.Handle(file, Fakes.Principal(userId ?? me.Id), session, s3, options, default);
        outgoing = [.. messages];
        return result;
    }

    [Fact]
    public async Task A_first_avatar_deletes_nothing()
    {
        await Set(File("image/png", 10));
        Assert.Empty(outgoing);
    }

    [Fact]
    public async Task Replacing_the_avatar_deletes_the_old_one()
    {
        var old = Guid.NewGuid();
        me.Apply(new AvatarSet(old));

        await Set(File("image/png", 10));

        Assert.Equal([new StoredFileUnused(SetAvatar.Key(me.Id, old))], outgoing);
    }

    [Fact]
    public async Task A_rejected_upload_deletes_nothing()
    {
        me.Apply(new AvatarSet(Guid.NewGuid()));

        await Set(File("image/gif", 10));

        Assert.Empty(outgoing);
    }

    [Fact]
    public async Task Uploads_the_image_and_sets_the_avatar()
    {
        PutObjectRequest? put = null;
        await s3.PutObjectAsync(Arg.Do<PutObjectRequest>(r => put = r), Arg.Any<CancellationToken>());

        var result = await Set(File("IMAGE/JPEG", 10));

        Assert.Equal(200, result.Status());
        Assert.Same(me, Assert.Single(session.SavedUsers()));
        Assert.Equal("bucket", put!.BucketName);
        Assert.Equal(SetAvatar.Key(me.Id, me.AvatarId!.Value), put.Key);
        Assert.Equal("image/jpeg", put.ContentType);
    }

    [Fact]
    public async Task Unknown_user_is_unauthorized() => Assert.Equal(401, (await Set(File("image/png", 10), Guid.NewGuid())).Status());

    [Fact]
    public async Task Empty_file_is_rejected() => Assert.Equal(400, (await Set(File("image/png", 0))).Status());

    [Fact]
    public async Task Too_large_is_rejected() => Assert.Equal(413, (await Set(File("image/png", SetAvatar.MaxBytes + 1))).Status());

    [Theory]
    [InlineData("image/svg+xml")]
    [InlineData("image/gif")]
    [InlineData("application/pdf")]
    public async Task Only_photos_are_allowed(string contentType)
    {
        Assert.Equal(415, (await Set(File(contentType, 10))).Status());
        await s3.DidNotReceiveWithAnyArgs().PutObjectAsync(default!, default);
    }
}

public class GetAvatarTests
{
    readonly IAmazonS3 s3 = Substitute.For<IAmazonS3>();
    readonly Storage options = new() { Bucket = "bucket" };
    readonly User user = Fakes.User();
    readonly Guid avatarId = Guid.NewGuid();

    public GetAvatarTests()
    {
        user.Apply(new AvatarSet(avatarId));
        s3.GetObjectAsync("bucket", SetAvatar.Key(user.Id, avatarId), Arg.Any<CancellationToken>()).Returns(_ =>
        {
            var obj = new GetObjectResponse { ResponseStream = new MemoryStream("img"u8.ToArray()) };
            obj.Headers.ContentType = "image/jpeg";
            return obj;
        });
    }

    [Fact]
    public async Task Serves_the_current_avatar_with_immutable_caching()
    {
        var response = new DefaultHttpContext().Response;

        var file = Assert.IsType<FileContentHttpResult>(await GetAvatar.Handle(avatarId, user, s3, options, response, default));

        Assert.Equal("img"u8.ToArray(), file.FileContents.ToArray());
        Assert.Equal("image/jpeg", file.ContentType);
        Assert.Equal("private, max-age=31536000, immutable", response.Headers.CacheControl);
        Assert.Equal("nosniff", response.Headers.XContentTypeOptions);
    }

    [Fact]
    public async Task A_replaced_avatar_is_not_found() =>
        Assert.Equal(404, (await GetAvatar.Handle(Guid.NewGuid(), user, s3, options, new DefaultHttpContext().Response, default)).Status());

    [Fact]
    public async Task Missing_object_is_not_found()
    {
        s3.GetObjectAsync("bucket", SetAvatar.Key(user.Id, avatarId), Arg.Any<CancellationToken>())
            .Returns<GetObjectResponse>(_ => throw new AmazonS3Exception("gone") { StatusCode = HttpStatusCode.NotFound });

        Assert.Equal(404, (await GetAvatar.Handle(avatarId, user, s3, options, new DefaultHttpContext().Response, default)).Status());
    }
}

public class AvatarViewTests
{
    [Fact]
    public async Task GetMe_returns_the_avatar_of_the_user_and_friends()
    {
        var session = Substitute.For<IQuerySession>();
        var friend = Fakes.User("f@x.y");
        var me = Fakes.User("me@x.y", null, friend.Id);
        Guid mine = Guid.NewGuid(), theirs = Guid.NewGuid();
        me.Apply(new AvatarSet(mine));
        friend.Apply(new AvatarSet(theirs));
        session.LoadAsync<User>(me.Id, Arg.Any<CancellationToken>()).Returns(me);
        session.LoadManyAsync<User>(Arg.Any<IEnumerable<Guid>>()).Returns([friend]);

        var response = (await GetMe.Handle(Fakes.Principal(me.Id), session)).Value<GetMe.Response>();

        Assert.Equal(mine, response.AvatarId);
        Assert.Equal(theirs, Assert.Single(response.Friends).AvatarId);
    }
}
