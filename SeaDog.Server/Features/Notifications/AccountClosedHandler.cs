using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Features.Notifications;

// Blocked and deleted users stay chat participants, so their devices go to stop pushes reaching them.
public static class AccountClosedHandler
{
    public static void Handle(UserBlocked msg, IDocumentSession session) => session.DeleteWhere<PushDevice>(d => d.UserId == msg.UserId);
    public static void Handle(UserDeleted msg, IDocumentSession session) => session.DeleteWhere<PushDevice>(d => d.UserId == msg.UserId);
}
