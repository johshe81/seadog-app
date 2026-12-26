using System.Linq.Expressions;
using SeaDog.Server.Features.Users;
using FirebaseAdmin.Messaging;
using Lib.Net.Http.WebPush;
using Marten.Linq;

namespace SeaDog.Server.Features.Notifications;

public static class InviteRequestedHandler
{
    public static async Task Handle(InviteRequested msg, IDocumentSession session, PushServiceClient push, FirebaseMessaging fcm, ILogger<InviteRequested> log, CancellationToken ct)
    {
        var admins = await session.QueryAsync(new Admins(), ct);
        if (!admins.Any()) return;
        await PushRequestedHandler.Send(Notice(msg), [.. admins.Select(a => a.Id)], session, push, fcm, log, ct);
    }

    public static Push Notice(InviteRequested msg) => new("New invite request", msg.Email, "/invites", "invites");
}

public class Admins : ICompiledListQuery<User>
{
    public Expression<Func<IMartenQueryable<User>, IEnumerable<User>>> QueryIs() => q => q.Where(u => u.IsAdmin);
}
