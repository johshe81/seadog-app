using SeaDog.Server.Features.Calendar;
using SeaDog.Server.Features.Notifications;

namespace SeaDog.Server.Tests.Features.Calendar;

public class CalendarNoticeHandlerTests
{
    [Fact]
    public void A_reminder_names_the_event_and_links_to_its_day()
    {
        var e = CalendarFakes.Event(Guid.NewGuid());

        var push = CalendarNoticeHandler.Reminder(new EventReminderDue(e.Id, e.OwnerId, e.Revision, 0, 10, e.StartsAt), e)!;

        Assert.Equal(("Lunch starts in 10 minutes", ""), (push.Title, push.Body));
        Assert.Equal($"/calendar?at={Uri.EscapeDataString(e.StartsAt.UtcDateTime.ToString("O"))}&event={e.Id}", push.Url);
        Assert.Equal($"event-{e.Id}", push.Tag);
    }

    [Fact]
    public void Reminders_from_before_an_edit_are_dropped()
    {
        var e = CalendarFakes.Event(Guid.NewGuid());
        var stale = new EventReminderDue(e.Id, e.OwnerId, e.Revision, 0, 10);
        e.Apply(new EventChanged(CalendarFakes.Details(reminders: [10])));

        Assert.Null(CalendarNoticeHandler.Reminder(stale, e));
    }

    [Fact]
    public void Reminders_of_deleted_events_are_dropped() => Assert.Null(CalendarNoticeHandler.Reminder(new EventReminderDue(Guid.NewGuid(), Guid.NewGuid(), 1, 0, 10), null));
}
