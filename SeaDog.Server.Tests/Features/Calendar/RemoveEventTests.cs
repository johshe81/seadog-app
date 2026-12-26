using SeaDog.Server.Features.Calendar;

namespace SeaDog.Server.Tests.Features.Calendar;

public class RemoveEventTests
{
    readonly Guid owner = Guid.NewGuid(), me = Guid.NewGuid();

    (IResult Result, List<object> Appended) Remove(CalendarEvent e, Guid? who = null)
    {
        var (stream, appended) = Fakes.Stream(e, e.Id);
        return (RemoveEvent.Handle(stream, Fakes.Principal(who ?? me)), appended);
    }

    [Fact]
    public void Removes_a_declined_event_from_your_calendar()
    {
        var (result, appended) = Remove(CalendarFakes.Event(owner, me).Answer(me, false));

        Assert.Equal(204, result.Status());
        Assert.Equal(new EventRemoved(me), Assert.Single(appended));
    }

    [Theory]
    [InlineData(null)]
    [InlineData(true)]
    public void Only_once_declined(bool? accepted)
    {
        var e = CalendarFakes.Event(owner, me);
        if (accepted is { } a) e.Answer(me, a);

        var (result, appended) = Remove(e);

        Assert.Equal(400, result.Status());
        Assert.Empty(appended);
    }

    [Fact]
    public void Only_guests()
    {
        var (result, appended) = Remove(CalendarFakes.Event(owner, me), owner);

        Assert.Equal(403, result.Status());
        Assert.Empty(appended);
    }
}
