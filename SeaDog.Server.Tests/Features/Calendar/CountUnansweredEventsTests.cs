using SeaDog.Server.Features.Calendar;

namespace SeaDog.Server.Tests.Features.Calendar;

public class CountUnansweredEventsTests
{
    static readonly DateTimeOffset Now = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);
    readonly Guid me = Guid.NewGuid();

    bool Pending(CalendarEvent e) => CountUnansweredEvents.Pending(me, Now).Compile()(e);

    CalendarEvent Event(DateTimeOffset endsAt, bool unanswered = true, DateTimeOffset? lastEndsAt = null) =>
        new() { EndsAt = endsAt, Unanswered = unanswered ? [me] : [], Repeats = lastEndsAt is not null, LastEndsAt = lastEndsAt ?? default };

    [Fact]
    public void Counts_an_unanswered_invite_to_an_event_not_over() => Assert.True(Pending(Event(Now.AddHours(1))));

    [Fact]
    public void Skips_answered_invites() => Assert.False(Pending(Event(Now.AddHours(1), unanswered: false)));

    [Fact]
    public void Skips_events_that_are_over() => Assert.False(Pending(Event(Now)));

    [Fact]
    public void Counts_a_repeating_event_until_its_last_occurrence_ends()
    {
        Assert.True(Pending(Event(Now.AddDays(-7), lastEndsAt: Now.AddDays(7))));
        Assert.False(Pending(Event(Now.AddDays(-7), lastEndsAt: Now.AddDays(-1))));
    }

    [Fact]
    public void Ignores_another_users_invites()
    {
        var e = Event(Now.AddHours(1));
        e.Unanswered = [Guid.NewGuid()];
        Assert.False(Pending(e));
    }
}
