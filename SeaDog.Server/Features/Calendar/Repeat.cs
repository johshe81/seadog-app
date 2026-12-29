using System.Text.Json.Serialization;

namespace SeaDog.Server.Features.Calendar;

[JsonConverter(typeof(JsonStringEnumConverter<RepeatUnit>))]
public enum RepeatUnit { Day, Week, Month, Year }

/// <summary>
/// Every `Interval` units from the event's start, in the time zone it was made in, so "Mondays 09:00" stays 09:00 across
/// daylight saving. `Weekdays` (1 = Monday … 7 = Sunday) picks days within each repeated week; a month or year repeats on the
/// start's day and skips months without it (the 31st, 29 February). It ends after `Count` occurrences or on the date `Until`
/// (inclusive, local), whichever is set; neither means never.
/// </summary>
public record Repeat(RepeatUnit Unit, int Interval = 1, int[]? Weekdays = null, DateOnly? Until = null, int? Count = null)
{
    public const int Max = 999;

    public string? Problem(DateOnly firstDay) =>
        Interval is < 1 or > Max ? "Repeat every 1 to 999."
        : Count is < 1 or > Max ? "Repeat 1 to 999 times."
        : Until < firstDay ? "The repeat must end after the event starts."
        : Weekdays is { Length: 0 } ? "Pick at least one day to repeat on."
        : Weekdays?.Any(d => d is < 1 or > 7) == true ? "Unknown weekday."
        : null;

    public Repeat Normalized() => this with
    {
        Weekdays = Unit == RepeatUnit.Week && Weekdays is not null ? [.. Weekdays.Distinct().Order()] : null,
        Count = Until is null ? Count : null,
    };
}

public record Occurrence(DateTimeOffset StartsAt, DateTimeOffset EndsAt);

public static class Recurrence
{
    // Never ending: far enough for any query, near enough for Postgres timestamps.
    public static readonly DateTimeOffset Forever = new(9999, 1, 1, 0, 0, 0, TimeSpan.Zero);

    // bounds a series with a pathological rule; nobody scrolls 100,000 occurrences ahead.
    const int MaxCandidates = 100_000;

    public static TimeZoneInfo? FindZone(string? id) => TimeZoneInfo.TryFindSystemTimeZoneById(id ?? "", out var zone) ? zone : null;

    /// <summary>Every occurrence in order, starting with the first; endless when the repeat never ends.</summary>
    public static IEnumerable<Occurrence> Occurrences(DateTimeOffset startsAt, DateTimeOffset endsAt, Repeat? repeat, string? timeZone)
    {
        var length = endsAt - startsAt;
        if (repeat is null)
        {
            yield return new(startsAt, endsAt);
            yield break;
        }

        var zone = FindZone(timeZone) ?? TimeZoneInfo.Utc;
        var first = TimeZoneInfo.ConvertTime(startsAt, zone).DateTime;
        var count = 0;
        foreach (var local in Candidates(first, repeat).Take(MaxCandidates))
        {
            if (repeat.Until is { } until && DateOnly.FromDateTime(local) > until) yield break;
            var start = new DateTimeOffset(local, zone.GetUtcOffset(local));
            // A series that lasts thousands of years would overflow, and fail every calendar it's on.
            yield return new(start, length < Forever - start ? start + length : Forever);
            if (++count == repeat.Count) yield break;
        }
    }

    /// <summary>When the last occurrence ends, or Forever.</summary>
    public static DateTimeOffset LastEnd(DateTimeOffset startsAt, DateTimeOffset endsAt, Repeat? repeat, string? timeZone) =>
        repeat is { Count: null, Until: null } ? Forever : Occurrences(startsAt, endsAt, repeat, timeZone).LastOrDefault()?.EndsAt ?? endsAt;

    // Local wall-clock starts matching the rule, from `first` on.
    static IEnumerable<DateTime> Candidates(DateTime first, Repeat repeat)
    {
        var unitDays = repeat.Unit switch { RepeatUnit.Day => 1, RepeatUnit.Week => 7, RepeatUnit.Month => 31, _ => 366 };
        for (var k = 0; ; k++)
        {
            var n = k * repeat.Interval;
            // Stops thousands of years out, before DateTime overflows.
            if ((long)n * unitDays > 2_000_000) yield break;
            switch (repeat.Unit)
            {
                case RepeatUnit.Day:
                    yield return first.AddDays(n);
                    break;
                case RepeatUnit.Week when repeat.Weekdays is { } days:
                    var monday = first.Date.AddDays(-((int)first.DayOfWeek + 6) % 7 + 7 * n) + first.TimeOfDay;
                    foreach (var d in days)
                        if (monday.AddDays(d - 1) is var day && day >= first) yield return day;
                    break;
                case RepeatUnit.Week:
                    yield return first.AddDays(7 * n);
                    break;
                case RepeatUnit.Month:
                case RepeatUnit.Year:
                    var months = repeat.Unit == RepeatUnit.Month ? n : 12 * n;
                    var month = new DateTime(first.Year, first.Month, 1).AddMonths(months);
                    if (first.Day <= DateTime.DaysInMonth(month.Year, month.Month))
                        yield return month.AddDays(first.Day - 1) + first.TimeOfDay;
                    break;
            }
        }
    }
}
