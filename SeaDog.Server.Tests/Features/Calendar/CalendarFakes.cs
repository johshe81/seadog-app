using SeaDog.Server.Features.Calendar;
using Wolverine;

namespace SeaDog.Server.Tests.Features.Calendar;

static class CalendarFakes
{
    public static EventDetails Details(string title = "Lunch", DateTimeOffset? startsAt = null, Guid[]? guests = null, int[]? reminders = null)
    {
        var start = startsAt ?? DateTimeOffset.UtcNow.AddDays(1);
        return new(title, "Bring cake", "Main St 1", start, start.AddHours(1), guests ?? [], reminders ?? []);
    }

    public static CalendarEvent Event(Guid owner, params Guid[] guests) =>
        CalendarEvent.Create(new EventCreated(Guid.NewGuid(), owner, Details(guests: guests, reminders: [10]), DateTimeOffset.UtcNow));

    public static CalendarEvent Answer(this CalendarEvent e, Guid guest, bool accept, params int[] reminders)
    {
        e.Apply(new EventAnswered(guest, accept, accept ? reminders : null));
        return e;
    }

    public static (EventReminderDue Message, DateTimeOffset? At)[] Scheduled(this IEnumerable<object> outgoing) =>
        [.. outgoing.OfType<DeliveryMessage<EventReminderDue>>().Select(d => (d.Message, d.Options!.ScheduledTime))];
}
