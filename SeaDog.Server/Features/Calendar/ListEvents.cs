using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Calendar;

public static class ListEvents
{
    public static readonly TimeSpan MaxRange = TimeSpan.FromDays(62);

    [Authorize]
    [WolverineGet("/api/events")]
    public static async Task<IResult> Handle(DateTimeOffset from, DateTimeOffset to, ClaimsPrincipal principal, IQuerySession session)
    {
        if (to <= from || to - from > MaxRange) return Results.Problem("Pick a range of up to 62 days.", statusCode: 400);

        var me = principal.UserId();
        var events = await session.Query<CalendarEvent>()
            .Where(e => e.Calendars.Contains(me) && e.StartsAt < to && (e.EndsAt > from || (e.Repeats && e.LastEndsAt > from)))
            .ToListAsync();
        var people = (await session.LoadManyAsync<User>(events.SelectMany(e => e.Guests.Select(g => g.UserId).Append(e.OwnerId)).Distinct()))
            .ToDictionary(u => u.Id);
        return Results.Ok(Expand(events, people, me, from, to));
    }

    /// <summary>One view per occurrence overlapping the range, soonest first.</summary>
    public static IEnumerable<EventView> Expand(IEnumerable<CalendarEvent> events, IReadOnlyDictionary<Guid, User> people, Guid viewer, DateTimeOffset from, DateTimeOffset to) =>
        events.SelectMany(e => e.Occurrences().TakeWhile(o => o.StartsAt < to).Where(o => o.EndsAt > from).Select(o => EventView.Of(e, people, viewer, o)))
            .OrderBy(v => v.StartsAt);
}
