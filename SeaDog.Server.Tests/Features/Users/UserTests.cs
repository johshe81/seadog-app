using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Users;

public class UserTests
{
    [Fact]
    public void Applies_registration_friends_and_name()
    {
        var friend = Guid.NewGuid();
        var user = User.Create(new UserRegistered(Guid.NewGuid(), "a@b.c", "hash"));
        user.Apply(new FriendAdded(friend));
        user.Apply(new NameSet("Ann"));

        Assert.Equal("a@b.c", user.Email);
        Assert.Equal("hash", user.PasswordHash);
        Assert.Equal([friend], user.Friends);
        Assert.Equal("Ann", user.Name);
    }

    [Fact]
    public void Applies_admin_and_blocking()
    {
        var user = User.Create(new UserRegistered(Guid.NewGuid(), "a@b.c", "hash"));
        Assert.Equal(Roles.User, user.Role);

        user.Apply(new AdminGranted());
        user.Apply(new UserBlocked(user.Id));
        Assert.Equal((Roles.Admin, true), (user.Role, user.Blocked));

        user.Apply(new UserUnblocked());
        Assert.False(user.Blocked);
    }

    [Fact]
    public void Saves_with_the_next_revision_so_a_stale_copy_is_rejected()
    {
        var user = User.Create(new UserRegistered(Guid.NewGuid(), "a@b.c", "hash"));
        user.Version = 7;
        var session = Fakes.Session();

        session.Save(user);

        session.Received().UpdateRevision(user, 8);
    }
}
