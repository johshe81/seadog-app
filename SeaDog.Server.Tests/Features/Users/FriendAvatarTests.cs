using Amazon.S3;
using Amazon.S3.Model;
using Marten;
using Microsoft.AspNetCore.Http.HttpResults;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class SetFriendAvatarTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly IAmazonS3 s3 = Substitute.For<IAmazonS3>();
    readonly Storage options = new() { Bucket = "bucket" };
    readonly User friend = Fakes.User("f@x.y");
    readonly User me;

    public SetFriendAvatarTests()
    {
        me = Fakes.User("me@x.y", null, friend.Id);
        session.LoadAsync<User>(me.Id, Arg.Any<CancellationToken>()).Returns(me);
    }

    static FormFile File(string contentType, long length) =>
        new(new MemoryStream(new byte[length]), 0, length, "file", "f.jpg") { Headers = new HeaderDictionary(), ContentType = contentType };

    List<object> outgoing = [];

    async Task<IResult> Set(IFormFile file, Guid? friendId = null, Guid? userId = null)
    {
        var (result, messages) = await SetFriendAvatar.Handle(friendId ?? friend.Id, file, Fakes.Principal(userId ?? me.Id), session, s3, options, default);
        outgoing = [.. messages];
        return result;
    }

    [Fact]
    public async Task A_first_photo_deletes_nothing()
    {
        await Set(File("image/png", 10));
        Assert.Empty(outgoing);
    }

    [Fact]
    public async Task Replacing_a_photo_deletes_the_old_one()
    {
        var old = Guid.NewGuid();
        me.Apply(new FriendAvatarSet(friend.Id, old));

        await Set(File("image/png", 10));

        Assert.Equal([new StoredFileUnused(SetFriendAvatar.Key(me.Id, old))], outgoing);
    }

    [Fact]
    public async Task Uploads_the_photo_to_my_own_folder_and_saves_it_on_me_only()
    {
        PutObjectRequest? put = null;
        await s3.PutObjectAsync(Arg.Do<PutObjectRequest>(r => put = r), Arg.Any<CancellationToken>());

        var result = await Set(File("image/png", 10));

        Assert.Equal(200, result.Status());
        Assert.Same(me, Assert.Single(session.SavedUsers()));
        Assert.Equal(SetFriendAvatar.Key(me.Id, me.FriendAvatars[friend.Id]), put!.Key);
        Assert.Equal("bucket", put.BucketName);
    }

    [Fact]
    public async Task Unknown_user_is_unauthorized() => Assert.Equal(401, (await Set(File("image/png", 10), userId: Guid.NewGuid())).Status());

    [Fact]
    public async Task Only_friends_can_get_a_photo()
    {
        Assert.Equal(404, (await Set(File("image/png", 10), Guid.NewGuid())).Status());
        await s3.DidNotReceiveWithAnyArgs().PutObjectAsync(default!, default);
    }

    [Theory]
    [InlineData("image/png", 0, 400)]
    [InlineData("image/png", SetAvatar.MaxBytes + 1, 413)]
    [InlineData("image/svg+xml", 10, 415)]
    public async Task Invalid_files_are_rejected(string contentType, long length, int status)
    {
        Assert.Equal(status, (await Set(File(contentType, length))).Status());
        Assert.Empty(session.SavedUsers());
    }
}

public class ClearFriendAvatarTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly Guid friendId = Guid.NewGuid();
    readonly User me;

    public ClearFriendAvatarTests()
    {
        me = Fakes.User("me@x.y", null, friendId);
        session.LoadAsync<User>(me.Id, Arg.Any<CancellationToken>()).Returns(me);
    }

    [Fact]
    public async Task Clears_a_set_photo_and_deletes_it()
    {
        var photo = Guid.NewGuid();
        me.Apply(new FriendAvatarSet(friendId, photo));

        var (result, outgoing) = await ClearFriendAvatar.Handle(friendId, Fakes.Principal(me.Id), session, default);

        Assert.Equal(204, result.Status());
        Assert.False(me.FriendAvatars.ContainsKey(friendId));
        Assert.Same(me, Assert.Single(session.SavedUsers()));
        Assert.Equal([new StoredFileUnused(SetFriendAvatar.Key(me.Id, photo))], outgoing);
    }

    [Fact]
    public async Task Nothing_to_clear_saves_nothing()
    {
        var (result, outgoing) = await ClearFriendAvatar.Handle(friendId, Fakes.Principal(me.Id), session, default);
        Assert.Equal(204, result.Status());
        Assert.Empty(session.SavedUsers());
        Assert.Empty(outgoing);
    }

    [Fact]
    public async Task Unknown_user_is_unauthorized() =>
        Assert.Equal(401, (await ClearFriendAvatar.Handle(friendId, Fakes.Principal(Guid.NewGuid()), session, default)).Item1.Status());

    [Fact]
    public void Clearing_drops_the_photo_from_the_user()
    {
        me.Apply(new FriendAvatarSet(friendId, Guid.NewGuid()));
        me.Apply(new FriendAvatarCleared(friendId));
        Assert.Empty(me.FriendAvatars);
    }
}

public class GetFriendAvatarTests
{
    readonly IQuerySession session = Substitute.For<IQuerySession>();
    readonly IAmazonS3 s3 = Substitute.For<IAmazonS3>();
    readonly Storage options = new() { Bucket = "bucket" };
    readonly Guid friendId = Guid.NewGuid();
    readonly Guid avatarId = Guid.NewGuid();
    readonly User me = Fakes.User("me@x.y");

    public GetFriendAvatarTests()
    {
        me.Apply(new FriendAvatarSet(friendId, avatarId));
        session.LoadAsync<User>(me.Id, Arg.Any<CancellationToken>()).Returns(me);
        s3.GetObjectAsync("bucket", SetFriendAvatar.Key(me.Id, avatarId), Arg.Any<CancellationToken>()).Returns(_ =>
        {
            var obj = new GetObjectResponse { ResponseStream = new MemoryStream("img"u8.ToArray()) };
            obj.Headers.ContentType = "image/jpeg";
            return obj;
        });
    }

    Task<IResult> Get(Guid? avatar = null, Guid? viewer = null) =>
        GetFriendAvatar.Handle(friendId, avatar ?? avatarId, Fakes.Principal(viewer ?? me.Id), session, s3, options, new DefaultHttpContext().Response, default);

    [Fact]
    public async Task Serves_my_photo_for_the_friend() =>
        Assert.Equal("img"u8.ToArray(), Assert.IsType<FileContentHttpResult>(await Get()).FileContents.ToArray());

    [Fact]
    public async Task Someone_else_cannot_see_it()
    {
        var other = Fakes.User("o@x.y", null, friendId);
        session.LoadAsync<User>(other.Id, Arg.Any<CancellationToken>()).Returns(other);

        Assert.Equal(404, (await Get(viewer: other.Id)).Status());
    }

    [Fact]
    public async Task A_replaced_photo_is_not_found() => Assert.Equal(404, (await Get(Guid.NewGuid())).Status());

    [Fact]
    public async Task Unknown_user_is_not_found() => Assert.Equal(404, (await Get(viewer: Guid.NewGuid())).Status());
}

public class FriendAvatarViewTests
{
    [Fact]
    public async Task GetMe_shows_my_photo_for_a_friend()
    {
        var session = Substitute.For<IQuerySession>();
        var friend = Fakes.User("f@x.y");
        var me = Fakes.User("me@x.y", null, friend.Id);
        var custom = Guid.NewGuid();
        me.Apply(new FriendAvatarSet(friend.Id, custom));
        session.LoadAsync<User>(me.Id, Arg.Any<CancellationToken>()).Returns(me);
        session.LoadManyAsync<User>(Arg.Any<IEnumerable<Guid>>()).Returns([friend]);

        var response = (await GetMe.Handle(Fakes.Principal(me.Id), session)).Value<GetMe.Response>();

        Assert.Equal(custom, Assert.Single(response.Friends).CustomAvatarId);
    }

    [Fact]
    public async Task GetChat_shows_my_photo_only_to_me()
    {
        var session = Substitute.For<IQuerySession>();
        var friend = Fakes.User("f@x.y");
        var me = Fakes.User("me@x.y", null, friend.Id);
        var custom = Guid.NewGuid();
        me.Apply(new FriendAvatarSet(friend.Id, custom));
        session.LoadManyAsync<User>(Arg.Any<Guid[]>()).Returns([me, friend]);
        var chat = Fakes.Chat(me.Id, friend.Id);

        var mine = (await GetChat.Handle(chat, Fakes.Principal(me.Id), session)).Value<GetChat.Response>();
        var theirs = (await GetChat.Handle(chat, Fakes.Principal(friend.Id), session)).Value<GetChat.Response>();

        Assert.Equal(custom, mine.Members.Single(m => m.Id == friend.Id).CustomAvatarId);
        Assert.All(theirs.Members, m => Assert.Null(m.CustomAvatarId));
    }
}
