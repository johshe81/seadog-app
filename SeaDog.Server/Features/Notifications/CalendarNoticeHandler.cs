using SeaDog.Server.Features.Calendar;
using FirebaseAdmin.Messaging;
using Lib.Net.Http.WebPush;
using Wolverine;

namespace SeaDog.Server.Features.Notifications;

public static class CalendarNoticeHandler
{
    public static Task Handle(EventNotice msg, IDocumentSession session, PushServiceClient push, FirebaseMessaging fcm, ILogger<EventNotice> log, CancellationToken ct) =>
        PushRequestedHandler.Send(Notification(msg.EventId, msg.StartsAt, msg.Title), msg.Recipients, session, push, fcm, log, ct);

    public static async Task<OutgoingMessages> Handle(EventReminderDue msg, IDocumentSession session, PushServiceClient push, FirebaseMessaging fcm, ILogger<EventReminderDue> log, CancellationToken ct)
    {
        var e = await session.LoadAsync<CalendarEvent>(msg.EventId, ct);
        var outgoing = new OutgoingMessages();
        if (Reminder(msg, e) is not { } notification) return outgoing;

        await PushRequestedHandler.Send(notification, [msg.UserId], session, push, fcm, log, ct);
        if (Reminders.Next(msg, e!.Occurrences(), DateTimeOffset.UtcNow) is var (next, at)) outgoing.Schedule(next, at);
        return outgoing;
    }

    /// <summary>Null when the event or the person's reminders changed after it was scheduled (that change scheduled fresh ones).</summary>
    public static Push? Reminder(EventReminderDue msg, CalendarEvent? e) =>
        e is null || !e.IsCurrent(msg) ? null : Notification(e.Id, msg.OccurrenceStartsAt, Reminders.Text(e.Title, msg.Minutes));

    // The calendar opens on the event's day and shows it.
    public static Push Notification(Guid eventId, DateTimeOffset startsAt, string title) =>
        new(title, "", $"/calendar?at={Uri.EscapeDataString(startsAt.UtcDateTime.ToString("O"))}&event={eventId}", $"event-{eventId}");
}
