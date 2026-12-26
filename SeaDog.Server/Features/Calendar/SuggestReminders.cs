using System.Security.Claims;
using SeaDog.Server.Common;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Calendar;

public static class SuggestReminders
{
    public static readonly int[] Defaults = [1, 10, 60, 180, 1440];

    [Authorize]
    [WolverineGet("/api/events/reminders")]
    public static async Task<int[]> Handle(ClaimsPrincipal principal, IQuerySession session)
    {
        var me = principal.UserId();
        // ponytail: an unanswered invite among the latest 10 leaves fewer than 10 to learn from; fine for a hint.
        var recent = await session.Query<CalendarEvent>()
            .Where(e => e.Calendars.Contains(me))
            .OrderByDescending(e => e.CreatedAt)
            .Take(10)
            .ToListAsync();
        return Suggest(recent.Select(e => e.RemindersOf(me)).OfType<int[]>());
    }

    /// <summary>The five reminders used most in `recent` (the user's own, newest event first; ties go to the newer), topped up with the defaults.</summary>
    public static int[] Suggest(IEnumerable<int[]> recent) =>
        [.. recent.SelectMany(r => r).GroupBy(m => m).OrderByDescending(g => g.Count()).Select(g => g.Key).Concat(Defaults).Distinct().Take(5)];
}
