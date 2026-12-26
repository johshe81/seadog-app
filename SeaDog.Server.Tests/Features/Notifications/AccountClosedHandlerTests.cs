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
}
