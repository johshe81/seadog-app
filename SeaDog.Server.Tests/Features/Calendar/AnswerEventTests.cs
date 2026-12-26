using SeaDog.Server.Features.Calendar;
using Marten;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Calendar;

public class AnswerEventTests
{
    readonly Guid owner = Guid.NewGuid(), me;
    readonly User guest = Fakes.User("guest@b.c", "Gus");
    readonly IDocumentSession session = Fakes.Session();

    public AnswerEventTests()
    {
        me = guest.Id;
        session.LoadAsync<User>(me, Arg.Any<CancellationToken>()).Returns(guest);
    }

    (IResult Result, List<object> Appended, List<object> Outgoing) Answer(CalendarEvent e, bool accept, int[]? reminders = null, Guid? who = null)
    {
        var (stream, appended) = Fakes.Stream(e, e.Id);
        var (result, outgoing) = AnswerEvent.Handle(new(accept, reminders), stream, Fakes.Principal(who ?? me), session).Result;
        return (result, appended, outgoing);
    }

    [Theory]
    [InlineData(true, "Gus accepted Lunch")]
    [InlineData(false, "Gus declined Lunch")]
    public void Tells_the_organizer(bool accept, string title)
    {
        var e = CalendarFakes.Event(owner, me);

        var (_, _, outgoing) = Answer(e, accept);

        Assert.Equal(new EventNotice(e.Id, e.StartsAt, [owner], title), Assert.Single(outgoing.OfType<EventNotice>()), new NoticeComparer());
    }

    [Fact]
    public void Changing_only_your_reminders_tells_nobody()
    {
        var (_, _, outgoing) = Answer(CalendarFakes.Event(owner, me).Answer(me, true, 10), true, [30]);

        Assert.Empty(outgoing.OfType<EventNotice>());
    }

    [Fact]
    public void Accepting_saves_and_schedules_your_own_reminders()
    {
        var e = CalendarFakes.Event(owner, me);

        var (result, appended, outgoing) = Answer(e, true, [60, 10, 60]);

        Assert.Equal(204, result.Status());
        var answered = Assert.IsType<EventAnswered>(Assert.Single(appended));
        Assert.Equal((me, true), (answered.UserId, answered.Accepted));
        Assert.Equal([10, 60], answered.Reminders!);
        Assert.Equal([(new EventReminderDue(e.Id, me, 1, 1, 10, e.StartsAt), e.StartsAt.AddMinutes(-10)), (new EventReminderDue(e.Id, me, 1, 1, 60, e.StartsAt), e.StartsAt.AddMinutes(-60))],
            outgoing.Scheduled());
    }

    [Fact]
    public void Accepting_again_changes_your_reminders_under_a_new_revision()
    {
        var e = CalendarFakes.Event(owner, me).Answer(me, true, 10);

        var (_, _, outgoing) = Answer(e, true, [30]);

        Assert.Equal([(new EventReminderDue(e.Id, me, 1, 2, 30, e.StartsAt), e.StartsAt.AddMinutes(-30))], outgoing.Scheduled());
    }

    [Fact]
    public void Declining_drops_reminders()
    {
        var (result, appended, outgoing) = Answer(CalendarFakes.Event(owner, me), false, [10]);

        Assert.Equal(204, result.Status());
        Assert.Equal(new EventAnswered(me, false), Assert.Single(appended));
        Assert.Empty(outgoing.Scheduled());
    }

    [Fact]
    public void Rejects_invalid_reminders()
    {
        var (result, appended, _) = Answer(CalendarFakes.Event(owner, me), true, [-5]);

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Only_guests()
    {
        var (result, appended, _) = Answer(CalendarFakes.Event(owner, me), true, who: owner);

        Assert.Equal(403, result.Status());
        Assert.Empty(appended);
    }
}
