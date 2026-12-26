using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;
using Wolverine;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Calendar;

public static class EditEvent
{
    [Authorize]
    [WolverinePut("/api/users/{userId}/events/{eventId}")]
    public static (IResult, OutgoingMessages) Handle(EventDetails body, [WriteAggregate("eventId")] IEventStream<CalendarEvent> stream, [Entity("userId")] User user, ClaimsPrincipal principal, bool? notify = null)
    {
        var e = stream.Aggregate!;
        if (user.Id != principal.UserId() || e.OwnerId != user.Id) return (Results.Problem("Only the organizer can edit this event.", statusCode: 403), []);
        var details = body.Normalized();
        if (details.Problem() is { } problem) return (Results.Problem(problem, statusCode: 400), []);
        var invited = e.Guests.Select(g => g.UserId).ToHashSet();
        Guid[] newcomers = [.. details.Guests.Where(g => !invited.Contains(g))];
        if (!newcomers.All(user.Friends.Contains)) return (Results.Problem("You can only invite friends.", statusCode: 400), []);

        stream.AppendOne(new EventChanged(details));

        var outgoing = new OutgoingMessages();
        Guid[] staying = [.. e.Guests.Where(g => g.Answer != Answer.Declined && details.Guests.Contains(g.UserId)).Select(g => g.UserId)];
        if (staying.Length > 0 && notify != false) outgoing.Add(new EventNotice(e.Id, details.StartsAt, staying, CalendarEvent.Changed(user, details.Title)));
        if (newcomers.Length > 0) outgoing.Add(new EventNotice(e.Id, details.StartsAt, newcomers, CalendarEvent.Invited(user, details.Title)));
        outgoing.ScheduleReminders(new EventReminderDue(e.Id, user.Id, e.Revision + 1, 0, 0), details.Occurrences(), details.Reminders);
        foreach (var g in e.Guests.Where(g => g.Answer == Answer.Accepted && details.Guests.Contains(g.UserId)))
            outgoing.ScheduleReminders(new EventReminderDue(e.Id, g.UserId, e.Revision + 1, g.ReminderRevision, 0), details.Occurrences(), g.Reminders ?? []);
        return (Results.NoContent(), outgoing);
    }
}
