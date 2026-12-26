using Marten;
using SeaDog.Server.Features.Calendar;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Tests.Features.Calendar;

public class ListEventsTests
{
    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(63)]
    public async Task Rejects_empty_backwards_or_long_ranges(int days)
    {
        var from = DateTimeOffset.UtcNow;
        var session = Substitute.For<IQuerySession>();

        Assert.Equal(400, (await ListEvents.Handle(from, from.AddDays(days), Fakes.Principal(Guid.NewGuid()), session)).Status());
        Assert.Empty(session.ReceivedCalls());
    }

    [Fact]
    public void Views_name_the_owner_and_guests_with_their_answers()
    {
        var owner = Fakes.User("o@x.y", "Olle");
        var ann = Fakes.User("ann@x.y");
        var gone = Guid.NewGuid();
        var e = CalendarFakes.Event(owner.Id, ann.Id, gone).Answer(ann.Id, true, 30);
        var people = new Dictionary<Guid, User> { [owner.Id] = owner, [ann.Id] = ann };

        var view = EventView.Of(e, people, owner.Id);

        Assert.Equal(("Olle", "Lunch", "Main St 1", "Bring cake"), (view.OwnerName, view.Title, view.Address, view.Description));
        Assert.Equal([new GuestView(ann.Id, "ann@x.y", Answer.Accepted), new GuestView(gone, "Deleted user", Answer.Pending)], view.Guests);
        Assert.Equal([10], view.Reminders);
        Assert.Equal([30], EventView.Of(e, people, ann.Id).Reminders);
        Assert.Empty(EventView.Of(e, people, gone).Reminders);
    }
}
