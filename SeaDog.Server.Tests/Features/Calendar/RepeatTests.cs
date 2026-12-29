using SeaDog.Server.Features.Calendar;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Calendar;

public class RepeatTests
{
    const string Stockholm = "Europe/Stockholm";

    // Local Stockholm wall-clock time, as a moment.
    static DateTimeOffset At(int year, int month, int day, int hour = 9, int minute = 0)
    {
        var local = new DateTime(year, month, day, hour, minute, 0);
        return new(local, Recurrence.FindZone(Stockholm)!.GetUtcOffset(local));
    }

    static DateTimeOffset[] Starts(DateTimeOffset first, Repeat repeat, int take = 10) =>
        [.. Recurrence.Occurrences(first, first.AddHours(1), repeat, Stockholm).Take(take).Select(o => o.StartsAt)];

    [Fact]
    public void Without_a_repeat_there_is_one_occurrence()
    {
        var first = At(2026, 12, 1);
        Assert.Equal([new Occurrence(first, first.AddHours(1))], Recurrence.Occurrences(first, first.AddHours(1), null, null));
        Assert.Equal(first.AddHours(1), Recurrence.LastEnd(first, first.AddHours(1), null, null));
    }

    [Fact]
    public void Repeats_every_day_a_number_of_times() =>
        Assert.Equal([At(2026, 12, 30), At(2026, 12, 31), At(2027, 1, 1)], Starts(At(2026, 12, 30), new(RepeatUnit.Day, Count: 3)));

    [Fact]
    public void Repeats_every_other_week_on_chosen_days_from_the_first_on()
    {
        // 2 December 2026 is a Wednesday, so that week's Monday is before the start and skipped.
        var starts = Starts(At(2026, 12, 2), new(RepeatUnit.Week, 2, [1, 3]), 4);
        Assert.Equal([At(2026, 12, 2), At(2026, 12, 14), At(2026, 12, 16), At(2026, 12, 28)], starts);
    }

    [Fact]
    public void Repeats_weekly_on_the_start_day_without_chosen_days() =>
        Assert.Equal([At(2026, 12, 2), At(2026, 12, 9)], Starts(At(2026, 12, 2), new(RepeatUnit.Week), 2));

    [Fact]
    public void Keeps_the_local_time_across_daylight_saving()
    {
        // Sweden moves to summer time on 29 March 2026.
        var starts = Starts(At(2026, 3, 22), new(RepeatUnit.Week, Count: 2));
        Assert.Equal([TimeSpan.FromHours(8), TimeSpan.FromHours(7)], starts.Select(s => s.UtcDateTime.TimeOfDay));
    }

    [Fact]
    public void Monthly_skips_months_without_the_day() =>
        Assert.Equal([At(2027, 1, 31), At(2027, 3, 31), At(2027, 5, 31)], Starts(At(2027, 1, 31), new(RepeatUnit.Month, Count: 3)));

    [Fact]
    public void Yearly_on_29_February_waits_for_leap_years() =>
        Assert.Equal([At(2028, 2, 29), At(2032, 2, 29)], Starts(At(2028, 2, 29), new(RepeatUnit.Year, Count: 2)));

    [Fact]
    public void Ends_on_a_date_including_it()
    {
        var repeat = new Repeat(RepeatUnit.Day, 2, Until: new DateOnly(2026, 12, 5));
        Assert.Equal([At(2026, 12, 1), At(2026, 12, 3), At(2026, 12, 5)], Starts(At(2026, 12, 1), repeat));
        Assert.Equal(At(2026, 12, 5, 10), Recurrence.LastEnd(At(2026, 12, 1), At(2026, 12, 1, 10), repeat, Stockholm));
    }

    [Fact]
    public void Never_ending_goes_on_and_ends_forever()
    {
        Assert.Equal(At(2027, 12, 1), Starts(At(2026, 12, 1), new(RepeatUnit.Month), 13)[12]);
        Assert.Equal(Recurrence.Forever, Recurrence.LastEnd(At(2026, 12, 1), At(2026, 12, 1, 10), new(RepeatUnit.Month), Stockholm));
    }

    public static TheoryData<Repeat, string> Invalid => new()
    {
        { new(RepeatUnit.Day, 0), "Repeat every 1 to 999." },
        { new(RepeatUnit.Day, Repeat.Max + 1), "Repeat every 1 to 999." },
        { new(RepeatUnit.Day, Count: 0), "Repeat 1 to 999 times." },
        { new(RepeatUnit.Day, Until: new DateOnly(2026, 11, 30)), "The repeat must end after the event starts." },
        { new(RepeatUnit.Week, Weekdays: []), "Pick at least one day to repeat on." },
        { new(RepeatUnit.Week, Weekdays: [8]), "Unknown weekday." },
    };

    [Theory]
    [MemberData(nameof(Invalid))]
    public void Rejects_invalid_repeats(Repeat repeat, string problem) =>
        Assert.Equal(problem, (CalendarFakes.Details(startsAt: At(2026, 12, 1)) with { Repeat = repeat, TimeZone = Stockholm }).Normalized().Problem());

    [Fact]
    public void A_repeat_needs_a_known_time_zone()
    {
        var details = CalendarFakes.Details() with { Repeat = new(RepeatUnit.Day) };
        Assert.Equal("Unknown time zone.", (details with { TimeZone = "Mars/Olympus" }).Problem());
        Assert.Null((details with { TimeZone = Stockholm }).Problem());
    }

    [Fact]
    public void Normalizing_keeps_weekdays_only_for_weeks_and_prefers_an_end_date_over_a_count()
    {
        Assert.Equal([1, 3], new Repeat(RepeatUnit.Week, Weekdays: [3, 1, 3]).Normalized().Weekdays!);
        Assert.Null(new Repeat(RepeatUnit.Day, Weekdays: [1]).Normalized().Weekdays);
        Assert.Null(new Repeat(RepeatUnit.Day, Until: new DateOnly(2027, 1, 1), Count: 5).Normalized().Count);
    }

    [Fact]
    public void A_repeating_event_knows_when_it_last_ends()
    {
        var e = CalendarEvent.Create(new EventCreated(Guid.NewGuid(), Guid.NewGuid(),
            CalendarFakes.Details(startsAt: At(2026, 12, 1)) with { Repeat = new(RepeatUnit.Day, Count: 3), TimeZone = Stockholm }, DateTimeOffset.UtcNow));

        Assert.True(e.Repeats);
        Assert.Equal(At(2026, 12, 3, 10), e.LastEndsAt);
        Assert.Equal(3, e.Occurrences().Count());
    }

    [Fact]
    public void Listing_shows_each_occurrence_in_the_range_with_the_series_start()
    {
        var owner = Fakes.User();
        var first = At(2026, 11, 2);
        var e = CalendarEvent.Create(new EventCreated(Guid.NewGuid(), owner.Id,
            CalendarFakes.Details(startsAt: first) with { Repeat = new(RepeatUnit.Week), TimeZone = Stockholm }, DateTimeOffset.UtcNow));

        var views = ListEvents.Expand([e], new Dictionary<Guid, User> { [owner.Id] = owner }, owner.Id, At(2026, 11, 16, 0), At(2026, 11, 30, 0)).ToList();

        Assert.Equal([At(2026, 11, 16), At(2026, 11, 23)], views.Select(v => v.StartsAt));
        Assert.All(views, v => Assert.Equal((first, first.AddHours(1), RepeatUnit.Week), (v.FirstStartsAt, v.FirstEndsAt, v.Repeat!.Unit)));
    }

    [Fact]
    public void Listing_limits_a_series_that_overlaps_itself_to_its_latest_occurrences()
    {
        var owner = Fakes.User();
        var first = At(2026, 1, 1);
        var e = CalendarEvent.Create(new EventCreated(Guid.NewGuid(), owner.Id,
            CalendarFakes.Details(startsAt: first) with { EndsAt = first.AddYears(300), Repeat = new(RepeatUnit.Day), TimeZone = Stockholm }, DateTimeOffset.UtcNow));

        var listed = ListEvents.Expand([e], new Dictionary<Guid, User> { [owner.Id] = owner }, owner.Id, At(2028, 1, 1), At(2028, 2, 1)).ToList();

        Assert.Equal(ListEvents.MaxPerEvent, listed.Count);
        Assert.Equal(31, listed.Count(o => o.StartsAt >= At(2028, 1, 1)));
    }

    [Fact]
    public void An_occurrence_ending_past_the_last_date_is_cut_off()
    {
        var first = At(2026, 1, 1);
        var occurrences = Recurrence.Occurrences(first, new(9999, 12, 31, 0, 0, 0, TimeSpan.Zero), new(RepeatUnit.Day), Stockholm).Take(400);
        Assert.All(occurrences, o => Assert.Equal(Recurrence.Forever, o.EndsAt));
    }

    [Fact]
    public void Each_reminder_sent_schedules_the_next_occurrences()
    {
        var first = DateTimeOffset.UtcNow.AddDays(1);
        var occurrences = Recurrence.Occurrences(first, first.AddHours(1), new(RepeatUnit.Day, Count: 2), "UTC").ToList();
        var sent = new EventReminderDue(Guid.NewGuid(), Guid.NewGuid(), 1, 0, 10, first);

        var (next, at) = Reminders.Next(sent, occurrences, first.AddMinutes(-10))!.Value;

        Assert.Equal((first.AddDays(1), first.AddDays(1).AddMinutes(-10)), (next.OccurrenceStartsAt, at));
        Assert.Null(Reminders.Next(next, occurrences, at));
    }

    [Fact]
    public void Creating_a_series_that_already_started_reminds_of_the_next_occurrence()
    {
        var me = Fakes.User();
        var first = DateTimeOffset.UtcNow.AddDays(-3).AddHours(2);
        var details = CalendarFakes.Details(startsAt: first, reminders: [30]) with { Repeat = new(RepeatUnit.Day), TimeZone = "UTC" };

        var (_, outgoing) = CreateEvent.Handle(details, me, Fakes.Principal(me.Id), Fakes.Session());

        var (message, at) = Assert.Single(outgoing.Scheduled());
        Assert.Equal(first.AddDays(3), message.OccurrenceStartsAt);
        Assert.Equal(first.AddDays(3).AddMinutes(-30), at);
    }
}
