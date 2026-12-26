using System.Linq.Expressions;
using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Calendar;

public static class CountUnansweredEvents
{
    public record Response(int Count);

    [Authorize]
    [WolverineGet("/api/events/unanswered")]
    public static async Task<Response> Handle(ClaimsPrincipal principal, IQuerySession session, TimeProvider time) =>
        new(await session.Query<CalendarEvent>().CountAsync(Pending(principal.UserId(), time.GetUtcNow())));

    // Invites `userId` hasn't answered to events that aren't over: a repeating one counts until its last occurrence ends.
    public static Expression<Func<CalendarEvent, bool>> Pending(Guid userId, DateTimeOffset now) =>
        e => e.Unanswered.Contains(userId) && (e.EndsAt > now || (e.Repeats && e.LastEndsAt > now));
}
