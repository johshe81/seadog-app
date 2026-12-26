using Marten;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http.HttpResults;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class AddFriendTests
{
    readonly User me = Fakes.User(), other = Fakes.User();
    readonly IDocumentSession session = Fakes.Session();

    public AddFriendTests() => session.LoadAsync<User>(other.Id, Arg.Any<CancellationToken>()).Returns(other);

    Task<IResult> Add(User user, Guid friendId, Guid? caller = null) =>
        AddFriend.Handle(new(friendId), user, Fakes.Principal(caller ?? user.Id), session);

    [Fact]
    public async Task Only_for_yourself()
    {
        Assert.Equal(403, (await Add(me, other.Id, caller: Guid.NewGuid())).Status());
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Befriends_both_ways()
    {
        Assert.Equal(204, (await Add(me, other.Id)).Status());

        Assert.Equal([other.Id], me.Friends);
        Assert.Equal([me.Id], other.Friends);
        Assert.Equal([me, other], session.SavedUsers());
    }

    [Fact]
    public async Task Not_yourself() => Assert.Equal(400, (await Add(me, me.Id)).Status());

    [Fact]
    public async Task Already_friends_conflicts()
    {
        me.Apply(new FriendAdded(other.Id));

        Assert.Equal(409, (await Add(me, other.Id)).Status());
        Assert.Empty(session.SavedUsers());
    }

    [Fact]
    public async Task Unknown_friend_is_not_found()
    {
        Assert.Equal(404, (await Add(me, Guid.NewGuid())).Status());
        Assert.Empty(session.SavedUsers());
    }
}

public class SetNameTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly User me = Fakes.User();

    public SetNameTests() => session.LoadAsync<User>(me.Id, Arg.Any<CancellationToken>()).Returns(me);

    [Theory]
    [InlineData("  Ann  ", "Ann")]
    [InlineData("   ", null)]
    [InlineData(null, null)]
    public async Task Sets_the_trimmed_name_or_clears_it(string? input, string? stored)
    {
        Assert.Equal(204, (await SetName.Handle(new(input), Fakes.Principal(me.Id), session)).Status());

        Assert.Equal(stored, me.Name);
        Assert.Same(me, Assert.Single(session.SavedUsers()));
    }

    [Fact]
    public async Task Caps_name_length() =>
        Assert.Equal(400, (await SetName.Handle(new(new string('x', 101)), Fakes.Principal(me.Id), session)).Status());

    [Fact]
    public async Task Unknown_user_is_unauthorized() =>
        Assert.Equal(401, (await SetName.Handle(new("Ann"), Fakes.Principal(Guid.NewGuid()), session)).Status());
}

public class GetMeTests
{
    readonly IQuerySession session = Substitute.For<IQuerySession>();

    [Fact]
    public async Task Returns_the_user_with_friends_sorted_by_email()
    {
        var zed = Fakes.User("zed@x.y");
        var amy = Fakes.User("amy@x.y", "Amy");
        var me = Fakes.User("me@x.y", "Me", zed.Id, amy.Id);
        session.LoadAsync<User>(me.Id, Arg.Any<CancellationToken>()).Returns(me);
        session.LoadManyAsync<User>(Arg.Any<IEnumerable<Guid>>()).Returns([zed, amy]);

        var response = (await GetMe.Handle(Fakes.Principal(me.Id), session)).Value<GetMe.Response>();

        Assert.Equal(("me@x.y", "Me"), (response.Email, response.Name));
        Assert.Equal([new UserView(amy.Id, "amy@x.y", "Amy"), new UserView(zed.Id, "zed@x.y", null)], response.Friends);
    }

    [Fact]
    public async Task Unknown_user_is_unauthorized() => Assert.Equal(401, (await GetMe.Handle(Fakes.Principal(Guid.NewGuid()), session)).Status());
}

public class SearchFriendsTests
{
    [Fact]
    public async Task Unknown_user_is_unauthorized() =>
        Assert.Equal(401, (await SearchFriends.Handle("a", Fakes.Principal(Guid.NewGuid()), Substitute.For<IQuerySession>())).Status());
}

public class LogoutTests
{
    [Fact]
    public void Signs_out_of_the_cookie_scheme_and_forgets_the_trusted_device()
    {
        var response = new DefaultHttpContext().Response;
        Assert.Equal([CookieAuthenticationDefaults.AuthenticationScheme], Assert.IsType<SignOutHttpResult>(Logout.Handle(response)).AuthenticationSchemes);

        var cookie = response.Headers.SetCookie.ToString();
        Assert.StartsWith($"{Login.DeviceCookie}=;", cookie);
        Assert.Contains("expires=Thu, 01 Jan 1970", cookie);
        Assert.Contains("path=/api/users", cookie);
    }
}
