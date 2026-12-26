using Marten;
using SeaDog.Server.Features.Calendar;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Calendar;

public class DeleteEventTests
{
    readonly User organizer = Fakes.User("me@b.c", "Me");
    readonly Guid ann = Guid.NewGuid(), bob = Guid.NewGuid(), cid = Guid.NewGuid();
    readonly IDocumentSession session = Fakes.Session();

    public DeleteEventTests() => session.LoadAsync<User>(organizer.Id, Arg.Any<CancellationToken>()).Returns(organizer);

    (IResult Result, List<object> Appended, List<object> Outgoing) Delete(CalendarEvent e, Guid who, bool? notify = null)
    {
        var (stream, appended) = Fakes.Stream(e, e.Id);
        var (result, outgoing) = DeleteEvent.Handle(stream, Fakes.Principal(who), session, notify).Result;
        return (result, appended, outgoing);
    }

    [Fact]
    public void The_organizer_deletes_it_and_tells_guests_who_have_not_declined()
    {
        var e = CalendarFakes.Event(organizer.Id, ann, bob, cid).Answer(ann, true).Answer(bob, false);

        var (result, appended, outgoing) = Delete(e, organizer.Id);

        Assert.Equal(204, result.Status());
        Assert.IsType<EventDeleted>(Assert.Single(appended));
        Assert.Equal(new EventNotice(e.Id, e.StartsAt, [ann, cid], "Me cancelled Lunch"), Assert.Single(outgoing.OfType<EventNotice>()), new NoticeComparer());
    }

    [Fact]
    public void Not_notifying_deletes_quietly()
    {
        var (result, appended, outgoing) = Delete(CalendarFakes.Event(organizer.Id, ann), organizer.Id, notify: false);

        Assert.Equal(204, result.Status());
        Assert.IsType<EventDeleted>(Assert.Single(appended));
        Assert.Empty(outgoing);
    }

    [Fact]
    public void Without_guests_nobody_is_told()
    {
        var (_, _, outgoing) = Delete(CalendarFakes.Event(organizer.Id), organizer.Id);

        Assert.Empty(outgoing);
    }

    [Fact]
    public void Guests_cannot()
    {
        var (result, appended, outgoing) = Delete(CalendarFakes.Event(organizer.Id, ann).Answer(ann, true), ann);

        Assert.Equal(403, result.Status());
        Assert.Empty(appended);
        Assert.Empty(outgoing);
    }

    [Fact]
    public void Deleting_removes_the_document() => Assert.True(CalendarFakes.Event(organizer.Id).ShouldDelete(new EventDeleted()));
}
