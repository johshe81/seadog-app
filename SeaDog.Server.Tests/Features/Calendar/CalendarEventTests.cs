using SeaDog.Server.Features.Calendar;

namespace SeaDog.Server.Tests.Features.Calendar;

public class CalendarEventTests
{
    readonly Guid me = Guid.NewGuid(), ann = Guid.NewGuid(), bob = Guid.NewGuid();

    [Fact]
    public void Guests_start_pending_and_see_it_on_their_calendar()
    {
        var e = CalendarFakes.Event(me, ann, bob);

        Assert.Equal([Answer.Pending, Answer.Pending], e.Guests.Select(g => g.Answer));
        Assert.Equal([me, ann, bob], e.Calendars);
        Assert.Equal([ann, bob], e.Unanswered);
        Assert.Equal([10], e.RemindersOf(me)!);
        Assert.Null(e.RemindersOf(ann));
        Assert.Equal(1, e.Revision);
    }

    [Fact]
    public void Declining_keeps_it_on_the_calendar_and_accepting_sets_your_own_reminders()
    {
        var e = CalendarFakes.Event(me, ann, bob).Answer(ann, false).Answer(bob, true, 30, 60);

        Assert.Equal([me, ann, bob], e.Calendars);
        Assert.Empty(e.Unanswered);
        Assert.Equal(Answer.Declined, e.AnswerOf(ann));
        Assert.Null(e.RemindersOf(ann));
        Assert.Equal([30, 60], e.RemindersOf(bob)!);
        Assert.Equal(1, e.GuestOf(bob)!.ReminderRevision);
        Assert.Null(e.AnswerOf(Guid.NewGuid()));
        Assert.Null(e.RemindersOf(Guid.NewGuid()));
    }

    [Fact]
    public void Removing_takes_it_off_the_calendar_until_answering_again_and_survives_edits()
    {
        var e = CalendarFakes.Event(me, ann, bob).Answer(ann, false);

        e.Apply(new EventRemoved(ann));
        Assert.Equal([me, bob], e.Calendars);
        Assert.Equal(Answer.Declined, e.AnswerOf(ann));

        e.Apply(new EventChanged(CalendarFakes.Details("Dinner", guests: [ann, bob])));
        Assert.Equal([me, bob], e.Calendars);

        e.Answer(ann, true, 30);
        Assert.Equal([me, ann, bob], e.Calendars);
        Assert.False(e.GuestOf(ann)!.Removed);
    }

    [Fact]
    public void Only_reminders_from_the_latest_edit_and_answer_are_current()
    {
        var e = CalendarFakes.Event(me, ann).Answer(ann, true, 30);

        Assert.True(e.IsCurrent(new EventReminderDue(e.Id, me, 1, 0, 10)));
        Assert.True(e.IsCurrent(new EventReminderDue(e.Id, ann, 1, 1, 30)));
        Assert.False(e.IsCurrent(new EventReminderDue(e.Id, ann, 1, 1, 10)));
        Assert.False(e.IsCurrent(new EventReminderDue(e.Id, ann, 1, 0, 30)));

        e.Answer(ann, true, 30);
        Assert.False(e.IsCurrent(new EventReminderDue(e.Id, ann, 1, 1, 30)));
        Assert.True(e.IsCurrent(new EventReminderDue(e.Id, ann, 1, 2, 30)));

        e.Apply(new EventChanged(CalendarFakes.Details(guests: [ann], reminders: [10])));
        Assert.False(e.IsCurrent(new EventReminderDue(e.Id, me, 1, 0, 10)));
        Assert.True(e.IsCurrent(new EventReminderDue(e.Id, me, 2, 0, 10)));
        Assert.True(e.IsCurrent(new EventReminderDue(e.Id, ann, 2, 2, 30)));

        e.Answer(ann, false);
        Assert.False(e.IsCurrent(new EventReminderDue(e.Id, ann, 2, 3, 30)));
    }

    [Fact]
    public void Changing_keeps_answers_of_guests_who_stay_and_bumps_the_revision()
    {
        var newcomer = Guid.NewGuid();
        var e = CalendarFakes.Event(me, ann, bob).Answer(ann, true, 30);

        e.Apply(new EventChanged(CalendarFakes.Details("Dinner", guests: [ann, newcomer])));

        Assert.Equal("Dinner", e.Title);
        Assert.Equal([(ann, Answer.Accepted), (newcomer, Answer.Pending)], e.Guests.Select(g => (g.UserId, g.Answer)));
        Assert.Equal([30], e.RemindersOf(ann)!);
        Assert.Equal([newcomer], e.Unanswered);
        Assert.Equal([me, ann, newcomer], e.Calendars);
        Assert.Equal(2, e.Revision);
    }

    public static TheoryData<EventDetails, string> Invalid
    {
        get
        {
            var ok = CalendarFakes.Details();
            return new()
            {
                { ok with { Title = " " }, "Title is required." },
                { ok with { Title = new string('x', EventDetails.MaxTitle + 1) }, "Title is too long." },
                { ok with { Description = new string('x', EventDetails.MaxDescription + 1) }, "Description is too long." },
                { ok with { Address = new string('x', EventDetails.MaxAddress + 1) }, "Address is too long." },
                { ok with { EndsAt = ok.StartsAt }, "The event must end after it starts." },
                { ok with { Guests = [.. Enumerable.Range(0, EventDetails.MaxGuests + 1).Select(_ => Guid.NewGuid())] }, "Too many guests." },
                { ok with { Reminders = [.. Enumerable.Range(1, EventDetails.MaxReminders + 1)] }, "Too many notifications." },
                { ok with { Reminders = [-1] }, "Notifications can be at most four weeks before." },
                { ok with { Reminders = [EventDetails.MaxReminderMinutes + 1] }, "Notifications can be at most four weeks before." },
            };
        }
    }

    [Theory]
    [MemberData(nameof(Invalid))]
    public void Rejects_invalid_details(EventDetails details, string problem) => Assert.Equal(problem, details.Normalized().Problem());

    [Fact]
    public void Accepts_a_reminder_at_the_start_and_four_weeks_before() =>
        Assert.Null(CalendarFakes.Details(reminders: [0, EventDetails.MaxReminderMinutes]).Problem());

    [Fact]
    public void Normalizing_trims_dedupes_sorts_and_fills_in_missing_fields()
    {
        var guest = Guid.NewGuid();
        var details = (CalendarFakes.Details(" Lunch ", guests: [guest, guest], reminders: [60, 10, 60]) with { Description = null!, Address = null! }).Normalized();

        Assert.Equal(("Lunch", "", ""), (details.Title, details.Description, details.Address));
        Assert.Equal([guest], details.Guests);
        Assert.Equal([10, 60], details.Reminders);

        var empty = (details with { Guests = null!, Reminders = null! }).Normalized();
        Assert.Empty(empty.Guests);
        Assert.Empty(empty.Reminders);
    }

    [Theory]
    [InlineData(0, "Lunch starts now")]
    [InlineData(1, "Lunch starts in 1 minute")]
    [InlineData(20, "Lunch starts in 20 minutes")]
    [InlineData(60, "Lunch starts in 1 hour")]
    [InlineData(180, "Lunch starts in 3 hours")]
    [InlineData(90, "Lunch starts in 90 minutes")]
    [InlineData(1440, "Lunch starts in 1 day")]
    [InlineData(2880, "Lunch starts in 2 days")]
    public void Reminder_text_says_how_soon(int minutes, string text) => Assert.Equal(text, Reminders.Text("Lunch", minutes));
}
