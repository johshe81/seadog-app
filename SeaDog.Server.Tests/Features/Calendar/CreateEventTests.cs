using Marten;
using SeaDog.Server.Features.Calendar;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Calendar;

public class CreateEventTests
{
    readonly Guid friend = Guid.NewGuid();

    (IResult Result, List<object> Outgoing, IDocumentSession Session) Create(User user, EventDetails details, Guid? principal = null)
    {
        var session = Fakes.Session();
        var (result, outgoing) = CreateEvent.Handle(details, user, Fakes.Principal(principal ?? user.Id), session);
        return (result, outgoing, session);
    }

    [Fact]
    public void Starts_the_event_invites_guests_and_schedules_reminders()
    {
        var me = Fakes.User(name: "Me", friends: friend);
        var start = DateTimeOffset.UtcNow.AddDays(1);

        var (result, outgoing, session) = Create(me, CalendarFakes.Details(" Lunch ", start, [friend], [60, 10]));

        Assert.Equal(201, result.Status());
        var args = Fakes.CallArgs(session.Events, "StartStream");
        var created = Assert.IsType<EventCreated>(Assert.Single((object[])args[1]!));
        Assert.Equal((args[0], me.Id, "Lunch"), (created.EventId, created.OwnerId, created.Details.Title));
        Assert.Equal(new EventNotice(created.EventId, start, [friend], "Me invited you to Lunch"), Assert.Single(outgoing.OfType<EventNotice>()), new NoticeComparer());
        Assert.Equal([(new EventReminderDue(created.EventId, me.Id, 1, 0, 10, start), start.AddMinutes(-10)), (new EventReminderDue(created.EventId, me.Id, 1, 0, 60, start), start.AddMinutes(-60))], outgoing.Scheduled());
    }

    [Fact]
    public void Without_guests_nobody_is_told_and_past_reminders_are_skipped()
    {
        var (result, outgoing, _) = Create(Fakes.User(), CalendarFakes.Details(startsAt: DateTimeOffset.UtcNow.AddMinutes(5), reminders: [1, 10]));

        Assert.Equal(201, result.Status());
        Assert.Empty(outgoing.OfType<EventNotice>());
        Assert.Equal([1], outgoing.Scheduled().Select(s => s.Message.Minutes));
    }

    [Fact]
    public void Only_as_yourself()
    {
        var (result, _, session) = Create(Fakes.User(), CalendarFakes.Details(), Guid.NewGuid());

        Assert.Equal(403, result.Status());
        Assert.Empty(session.Events.ReceivedCalls());
    }

    [Fact]
    public void Only_friends_can_be_invited()
    {
        var me = Fakes.User(friends: friend);

        var (result, _, session) = Create(me, CalendarFakes.Details(guests: [friend, Guid.NewGuid()]));

        Assert.Equal(400, result.Status());
        Assert.Equal("You can only invite friends.", result.Detail());
        Assert.Empty(session.Events.ReceivedCalls());
    }

    [Fact]
    public void Rejects_invalid_details()
    {
        var (result, outgoing, session) = Create(Fakes.User(), CalendarFakes.Details(title: ""));

        Assert.Equal(400, result.Status());
        Assert.Empty(outgoing);
        Assert.Empty(session.Events.ReceivedCalls());
    }
}

// Records compare arrays by reference.
class NoticeComparer : IEqualityComparer<EventNotice>
{
    public bool Equals(EventNotice? a, EventNotice? b) =>
        a is not null && b is not null && (a.EventId, a.StartsAt, a.Title) == (b.EventId, b.StartsAt, b.Title) && a.Recipients.SequenceEqual(b.Recipients);
    public int GetHashCode(EventNotice n) => n.EventId.GetHashCode();
}
