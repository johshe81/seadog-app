using System.Linq.Expressions;
using Marten;
using SeaDog.Server.Features.Notifications;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Notifications;

public class AccountClosedHandlerTests
{
    readonly IDocumentSession session = Fakes.Session();
    readonly Guid ann = Guid.NewGuid();

    Func<PushDevice, bool> Deleted()
    {
        var where = (Expression<Func<PushDevice, bool>>)Fakes.CallArgs(session, nameof(IDocumentSession.DeleteWhere))[0]!;
        return where.Compile();
    }

    void AssertDeletesOnlyAnnsDevices()
    {
        var deleted = Deleted();
        Assert.True(deleted(new PushDevice { Id = "a", UserId = ann }));
        Assert.False(deleted(new PushDevice { Id = "b", UserId = Guid.NewGuid() }));
    }

    [Fact]
    public void Blocking_stops_pushes_to_the_users_devices()
    {
        AccountClosedHandler.Handle(new UserBlocked(ann), session);
        AssertDeletesOnlyAnnsDevices();
    }

    [Fact]
    public void Deleting_stops_pushes_to_the_users_devices()
    {
        AccountClosedHandler.Handle(new UserDeleted(ann), session);
        AssertDeletesOnlyAnnsDevices();
    }

    [Fact]
    public async Task Ending_every_session_stops_pushes_to_devices_from_before_but_not_to_ones_registered_since()
    {
        var user = User.Create(new UserRegistered(ann, "ann@sea.dog", "new hash"));
        session.LoadAsync<User>(ann, Arg.Any<CancellationToken>()).Returns(user);

        await AccountClosedHandler.Handle(new SignedOutEverywhere(ann), session, default);

        AssertDeletesOnlyAnnsDevices();
        var deleted = Deleted();
        Assert.True(deleted(new PushDevice { UserId = ann, Stamp = Login.Stamp("old hash") }));
        Assert.False(deleted(new PushDevice { UserId = ann, Stamp = Login.Stamp("new hash") }));
    }

    [Fact]
    public async Task Ending_the_sessions_of_a_user_deleted_since_does_nothing()
    {
        await AccountClosedHandler.Handle(new SignedOutEverywhere(ann), session, default);

        Assert.DoesNotContain(session.ReceivedCalls(), c => c.GetMethodInfo().Name == nameof(IDocumentSession.DeleteWhere));
    }
}
