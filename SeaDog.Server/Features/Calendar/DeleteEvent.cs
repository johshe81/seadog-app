using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Calendar;

public static class DeleteEvent
{
    // The stream stays for the event history; the CalendarEvent document goes, which drops it from every calendar and voids its reminders.
    [Authorize]
    [WolverineDelete("/api/events/{eventId}")]
    public static async Task<(IResult, OutgoingMessages)> Handle([WriteAggregate("eventId")] IEventStream<CalendarEvent> stream, ClaimsPrincipal principal, IDocumentSession session, bool? notify = null)
    {
        var e = stream.Aggregate!;
        if (e.OwnerId != principal.UserId()) return (Results.Problem("Only the organizer can delete this event.", statusCode: 403), []);

        stream.AppendOne(new EventDeleted());
        var outgoing = new OutgoingMessages();
        Guid[] told = [.. e.Guests.Where(g => g.Answer != Answer.Declined).Select(g => g.UserId)];
        if (told.Length > 0 && notify != false && await session.LoadAsync<User>(e.OwnerId) is { } owner)
            outgoing.Add(new EventNotice(e.Id, e.StartsAt, told, CalendarEvent.Cancelled(owner, e.Title)));
        return (Results.NoContent(), outgoing);
    }
}
