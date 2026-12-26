using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Calendar;

public static class RemoveEvent
{
    [Authorize]
    [WolverinePost("/api/events/{eventId}/remove")]
    public static IResult Handle([WriteAggregate("eventId")] IEventStream<CalendarEvent> stream, ClaimsPrincipal principal)
    {
        var me = principal.UserId();
        if (stream.Aggregate!.GuestOf(me) is not { } guest) return Results.Problem("You're not invited to this event.", statusCode: 403);
        if (guest.Answer != Answer.Declined) return Results.Problem("Decline the event before removing it.", statusCode: 400);

        stream.AppendOne(new EventRemoved(me));
        return Results.NoContent();
    }
}
