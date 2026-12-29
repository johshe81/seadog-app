using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Features.Notifications;

// Blocked and deleted users stay chat participants, so their devices go to stop pushes reaching them.
public static class AccountClosedHandler
{
    public static void Handle(UserBlocked msg, IDocumentSession session) => session.DeleteWhere<PushDevice>(d => d.UserId == msg.UserId);
    public static void Handle(UserDeleted msg, IDocumentSession session) => session.DeleteWhere<PushDevice>(d => d.UserId == msg.UserId);

    // Devices registered since the password change carry its stamp and stay, however late this runs.
    public static async Task Handle(SignedOutEverywhere msg, IDocumentSession session, CancellationToken ct)
    {
        if (await session.LoadAsync<User>(msg.UserId, ct) is not { } user) return;
        var stamp = Login.Stamp(user.PasswordHash);
        session.DeleteWhere<PushDevice>(d => d.UserId == msg.UserId && (d.Stamp == null || d.Stamp != stamp));
    }
}
