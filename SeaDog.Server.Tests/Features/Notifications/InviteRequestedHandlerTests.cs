using Lib.Net.Http.WebPush;
using Marten;
using Microsoft.Extensions.Logging.Abstractions;
using SeaDog.Server.Features.Notifications;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Notifications;

public class InviteRequestedHandlerTests
{
    [Fact]
    public async Task Without_admins_pushes_nothing()
    {
        var session = Fakes.Session();
        session.QueryAsync(Arg.Any<Admins>(), Arg.Any<CancellationToken>()).Returns([]);

        await InviteRequestedHandler.Handle(new InviteRequested("new@sea.dog"), session, new PushServiceClient(new HttpClient()), null!, NullLogger<InviteRequested>.Instance, default);

        Assert.Equal([nameof(IDocumentSession.QueryAsync)], session.ReceivedCalls().Select(c => c.GetMethodInfo().Name));
    }

    [Fact]
    public void Tells_admins_who_asked_and_links_to_the_invites_page() =>
        Assert.Equal(new Push("New invite request", "new@sea.dog", "/invites", "invites"), InviteRequestedHandler.Notice(new InviteRequested("new@sea.dog")));
}
