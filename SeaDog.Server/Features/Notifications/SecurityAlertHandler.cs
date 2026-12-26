using SeaDog.Server.Features.Users;
using FirebaseAdmin.Messaging;
using Lib.Net.Http.WebPush;

namespace SeaDog.Server.Features.Notifications;

public static class SecurityAlertHandler
{
    public static Task Handle(SecurityAlert msg, IDocumentSession session, PushServiceClient push, FirebaseMessaging fcm, ILogger<SecurityAlert> log, CancellationToken ct) =>
        PushRequestedHandler.Send(Notification(msg), [msg.UserId], session, push, fcm, log, ct);

    public static Push Notification(SecurityAlert msg) =>
        new(msg.Text, "If this wasn’t you, change your password and recovery code now.", "/settings", "security");
}
