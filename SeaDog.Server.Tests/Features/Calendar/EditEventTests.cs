using SeaDog.Server.Features.Calendar;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Calendar;

public class EditEventTests
{
    readonly Guid ann = Guid.NewGuid(), bob = Guid.NewGuid(), cid = Guid.NewGuid(), newcomer = Guid.NewGuid();

    (IResult Result, List<object> Appended, List<object> Outgoing) Edit(CalendarEvent e, User user, EventDetails details, Guid? principal = null, bool? notify = null)
    {
        var (stream, appended) = Fakes.Stream(e, e.Id);
        var (result, outgoing) = EditEvent.Handle(details, stream, user, Fakes.Principal(principal ?? user.Id), notify);
        return (result, appended, outgoing);
    }

    [Fact]
    public void Saves_the_change_tells_guests_who_stay_invites_newcomers_and_reschedules_everyone_going()
    {
        var me = Fakes.User(name: "Me", friends: [ann, bob, cid, newcomer]);
        var e = CalendarFakes.Event(me.Id, ann, bob, cid).Answer(ann, true, 60).Answer(bob, false).Answer(cid, true, 5);
        var start = DateTimeOffset.UtcNow.AddDays(2);
        var details = CalendarFakes.Details("Dinner", start, [ann, bob, newcomer], [30]);

        var (result, appended, outgoing) = Edit(e, me, details);

        Assert.Equal(204, result.Status());
        var changed = Assert.IsType<EventChanged>(Assert.Single(appended)).Details;
        Assert.Equal(("Dinner", start), (changed.Title, changed.StartsAt));
        Assert.Equal([ann, bob, newcomer], changed.Guests);
        var notices = outgoing.OfType<EventNotice>().ToList();
        Assert.Equal(2, notices.Count);
        Assert.Equal(new EventNotice(e.Id, start, [ann], "Me changed Dinner"), notices[0], new NoticeComparer());
        Assert.Equal(new EventNotice(e.Id, start, [newcomer], "Me invited you to Dinner"), notices[1], new NoticeComparer());
        Assert.Equal([(new EventReminderDue(e.Id, me.Id, 2, 0, 30, start), start.AddMinutes(-30)), (new EventReminderDue(e.Id, ann, 2, 1, 60, start), start.AddMinutes(-60))],
            outgoing.Scheduled());
    }

    [Fact]
    public void Not_notifying_still_saves_invites_newcomers_and_reschedules()
    {
        var me = Fakes.User(name: "Me", friends: [ann, newcomer]);
        var e = CalendarFakes.Event(me.Id, ann).Answer(ann, true, 60);
        var start = DateTimeOffset.UtcNow.AddDays(2);

        var (result, appended, outgoing) = Edit(e, me, CalendarFakes.Details("Dinner", start, [ann, newcomer]), notify: false);

        Assert.Equal(204, result.Status());
        Assert.IsType<EventChanged>(Assert.Single(appended));
        Assert.Equal(new EventNotice(e.Id, start, [newcomer], "Me invited you to Dinner"), Assert.Single(outgoing.OfType<EventNotice>()), new NoticeComparer());
        Assert.Equal([(new EventReminderDue(e.Id, ann, 2, 1, 60, start), start.AddMinutes(-60))], outgoing.Scheduled());
    }

    [Fact]
    public void Guests_already_invited_can_stay_without_being_friends()
    {
        var me = Fakes.User();

        var (result, _, outgoing) = Edit(CalendarFakes.Event(me.Id, ann), me, CalendarFakes.Details(guests: [ann]));

        Assert.Equal(204, result.Status());
        Assert.Equal([ann], Assert.Single(outgoing.OfType<EventNotice>()).Recipients);
    }

    [Fact]
    public void Removed_guests_are_not_told()
    {
        var me = Fakes.User();

        var (result, _, outgoing) = Edit(CalendarFakes.Event(me.Id, ann), me, CalendarFakes.Details());

        Assert.Equal(204, result.Status());
        Assert.Empty(outgoing.OfType<EventNotice>());
    }

    [Fact]
    public void Only_the_organizer()
    {
        var me = Fakes.User();

        var (result, appended, _) = Edit(CalendarFakes.Event(Guid.NewGuid(), me.Id), me, CalendarFakes.Details());

        Assert.Equal(403, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Only_as_yourself()
    {
        var me = Fakes.User();

        Assert.Equal(403, Edit(CalendarFakes.Event(me.Id), me, CalendarFakes.Details(), Guid.NewGuid()).Result.Status());
    }

    [Fact]
    public void Only_friends_can_be_added()
    {
        var me = Fakes.User();

        var (result, appended, _) = Edit(CalendarFakes.Event(me.Id), me, CalendarFakes.Details(guests: [newcomer]));

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Rejects_invalid_details()
    {
        var me = Fakes.User();

        var (result, appended, _) = Edit(CalendarFakes.Event(me.Id), me, CalendarFakes.Details() with { EndsAt = DateTimeOffset.UtcNow.AddDays(-1) });

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }
}
