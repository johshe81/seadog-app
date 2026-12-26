using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;
using Wolverine;
using Wolverine.Persistence;

namespace SeaDog.Server.Features.Calendar;

public static class CreateEvent
{
    [Authorize]
    [WolverinePost("/api/users/{userId}/events")]
    public static (IResult, OutgoingMessages) Handle(EventDetails body, [Entity("userId")] User user, ClaimsPrincipal principal, IDocumentSession session)
    {
        if (user.Id != principal.UserId()) return (Results.Problem("You can only create events as yourself.", statusCode: 403), []);
        var details = body.Normalized();
        if (details.Problem() is { } problem) return (Results.Problem(problem, statusCode: 400), []);
        if (!details.Guests.All(user.Friends.Contains)) return (Results.Problem("You can only invite friends.", statusCode: 400), []);

        var id = Guid.CreateVersion7();
        session.Events.StartStream<CalendarEvent>(id, new EventCreated(id, user.Id, details, DateTimeOffset.UtcNow));

        var outgoing = new OutgoingMessages();
        if (details.Guests.Length > 0) outgoing.Add(new EventNotice(id, details.StartsAt, details.Guests, CalendarEvent.Invited(user, details.Title)));
        outgoing.ScheduleReminders(new EventReminderDue(id, user.Id, 1, 0, 0), details.Occurrences(), details.Reminders);
        return (Results.Created($"/api/events/{id}", new { id }), outgoing);
    }
}
