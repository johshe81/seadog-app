using System.Text.Json.Serialization;
using Wolverine;
using SeaDog.Server.Features.Users;

namespace SeaDog.Server.Features.Calendar;

// Unlike chats, events are stored in plain text: the server needs the title and time to push reminders.
// Reminders are minutes before StartsAt: EventDetails.Reminders are the organizer's, each guest picks their own when accepting.
public record EventCreated(Guid EventId, Guid OwnerId, EventDetails Details, DateTimeOffset CreatedAt);
public record EventChanged(EventDetails Details);
public record EventAnswered(Guid UserId, bool Accepted, int[]? Reminders = null);
public record EventRemoved(Guid UserId);
public record EventDeleted;

// TimeZone is the IANA zone the event was made in, which a Repeat follows.
public record EventDetails(string Title, string Description, string Address, DateTimeOffset StartsAt, DateTimeOffset EndsAt, Guid[] Guests, int[] Reminders,
    Repeat? Repeat = null, string? TimeZone = null)
{
    public const int MaxTitle = 200, MaxDescription = 4000, MaxAddress = 500, MaxGuests = 50, MaxReminders = 10;
    public const int MaxReminderMinutes = 4 * 7 * 24 * 60;

    /// <summary>Null when valid, else what's wrong.</summary>
    public string? Problem() =>
        string.IsNullOrWhiteSpace(Title) ? "Title is required."
        : Title.Length > MaxTitle ? "Title is too long."
        : Description.Length > MaxDescription ? "Description is too long."
        : Address.Length > MaxAddress ? "Address is too long."
        : EndsAt <= StartsAt ? "The event must end after it starts."
        : Guests.Length > MaxGuests ? "Too many guests."
        : ReminderProblem(Reminders)
        ?? (Repeat is null ? null
            : Recurrence.FindZone(TimeZone) is not { } zone ? "Unknown time zone."
            : Repeat.Problem(DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(StartsAt, zone).DateTime)));

    public IEnumerable<Occurrence> Occurrences() => Recurrence.Occurrences(StartsAt, EndsAt, Repeat, TimeZone);

    public static string? ReminderProblem(int[] reminders) =>
        reminders.Length > MaxReminders ? "Too many notifications."
        : reminders.Any(m => m is < 0 or > MaxReminderMinutes) ? "Notifications can be at most four weeks before."
        : null;

    public static int[] NormalizedReminders(int[]? reminders) => [.. (reminders ?? []).Distinct().Order()];

    // Request bodies may leave any of these out.
    public EventDetails Normalized() => this with
    {
        Title = (Title ?? "").Trim(),
        Description = (Description ?? "").Trim(),
        Address = (Address ?? "").Trim(),
        Guests = [.. (Guests ?? []).Distinct()],
        Reminders = NormalizedReminders(Reminders),
        Repeat = Repeat?.Normalized(),
    };
}

[JsonConverter(typeof(JsonStringEnumConverter<Answer>))]
public enum Answer { Pending, Accepted, Declined }

// ReminderRevision counts the guest's answers, so a reminder scheduled before they changed theirs can tell it's stale.
// Removed: a guest who declined took it off their calendar; answering again puts it back.
public record Guest(Guid UserId, Answer Answer, int[]? Reminders = null, int ReminderRevision = 0, bool Removed = false);

// Scheduled at each of one person's reminder times, for one occurrence; sending it schedules the next occurrence's. It's
// stale once the event was edited (Revision) or the guest answered again (ReminderRevision), since both schedule fresh ones.
public record EventReminderDue(Guid EventId, Guid UserId, int Revision, int ReminderRevision, int Minutes, DateTimeOffset OccurrenceStartsAt = default);

// An invite or change for guests to hear about; Title is the whole notification.
public record EventNotice(Guid EventId, DateTimeOffset StartsAt, Guid[] Recipients, string Title);

public class CalendarEvent
{
    public Guid Id { get; set; }
    public Guid OwnerId { get; set; }
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public string Address { get; set; } = "";
    public DateTimeOffset StartsAt { get; set; }
    public DateTimeOffset EndsAt { get; set; }
    public List<Guest> Guests { get; set; } = [];
    public int[] Reminders { get; set; } = [];
    public Repeat? Repeat { get; set; }
    public string? TimeZone { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public int Revision { get; set; }
    // Kept for querying: whose calendars show it (the owner and guests who haven't removed it), and who hasn't answered.
    public Guid[] Calendars { get; set; } = [];
    public Guid[] Unanswered { get; set; } = [];
    // Also for querying: whether it repeats, and when its last occurrence ends (Recurrence.Forever if never).
    public bool Repeats { get; set; }
    public DateTimeOffset LastEndsAt { get; set; }

    public static CalendarEvent Create(EventCreated e)
    {
        var created = new CalendarEvent { Id = e.EventId, OwnerId = e.OwnerId, CreatedAt = e.CreatedAt };
        created.Set(e.Details);
        return created;
    }

    public void Apply(EventChanged e) => Set(e.Details);

    public void Apply(EventAnswered e)
    {
        var i = Guests.FindIndex(g => g.UserId == e.UserId);
        if (i >= 0) Guests[i] = Guests[i] with
        {
            Answer = e.Accepted ? Answer.Accepted : Answer.Declined,
            Reminders = e.Accepted ? e.Reminders ?? [] : null,
            ReminderRevision = Guests[i].ReminderRevision + 1,
            Removed = false,
        };
        UpdateCalendars();
    }

    public void Apply(EventRemoved e)
    {
        var i = Guests.FindIndex(g => g.UserId == e.UserId);
        if (i >= 0) Guests[i] = Guests[i] with { Removed = true };
        UpdateCalendars();
    }

    public bool ShouldDelete(EventDeleted _) => true;

    void Set(EventDetails d)
    {
        (Title, Description, Address, StartsAt, EndsAt, Reminders, Repeat, TimeZone) = (d.Title, d.Description, d.Address, d.StartsAt, d.EndsAt, d.Reminders, d.Repeat, d.TimeZone);
        (Repeats, LastEndsAt) = (Repeat is not null, Recurrence.LastEnd(StartsAt, EndsAt, Repeat, TimeZone));
        Guests = [.. d.Guests.Select(id => Guests.FirstOrDefault(g => g.UserId == id) ?? new Guest(id, Answer.Pending))];
        Revision++;
        UpdateCalendars();
    }

    void UpdateCalendars()
    {
        Calendars = [OwnerId, .. Guests.Where(g => !g.Removed).Select(g => g.UserId)];
        Unanswered = [.. Guests.Where(g => g.Answer == Answer.Pending).Select(g => g.UserId)];
    }

    public IEnumerable<Occurrence> Occurrences() => Recurrence.Occurrences(StartsAt, EndsAt, Repeat, TimeZone);

    public Guest? GuestOf(Guid userId) => Guests.FirstOrDefault(g => g.UserId == userId);

    public Answer? AnswerOf(Guid userId) => GuestOf(userId)?.Answer;

    /// <summary>The reminders `userId` gets: the organizer's, or an accepted guest's own; null for anyone else.</summary>
    public int[]? RemindersOf(Guid userId) =>
        userId == OwnerId ? Reminders : GuestOf(userId) is { Answer: Answer.Accepted } g ? g.Reminders ?? [] : null;

    public bool IsCurrent(EventReminderDue msg) =>
        msg.Revision == Revision && msg.ReminderRevision == (GuestOf(msg.UserId)?.ReminderRevision ?? 0)
        && RemindersOf(msg.UserId)?.Contains(msg.Minutes) == true;

    public static string Invited(User owner, string title) => $"{owner.Name ?? owner.Email} invited you to {title}";
    public static string Changed(User owner, string title) => $"{owner.Name ?? owner.Email} changed {title}";
    public static string Cancelled(User owner, string title) => $"{owner.Name ?? owner.Email} cancelled {title}";
    public static string Answered(User guest, bool accepted, string title) => $"{guest.Name ?? guest.Email} {(accepted ? "accepted" : "declined")} {title}";
}

public static class Reminders
{
    /// <summary>Schedules each of one person's reminders for the first occurrence it's still ahead of, filling in `template`.</summary>
    public static void ScheduleReminders(this OutgoingMessages outgoing, EventReminderDue template, IEnumerable<Occurrence> occurrences, int[] reminders)
    {
        foreach (var minutes in reminders)
            if (Next(template with { Minutes = minutes }, occurrences, DateTimeOffset.UtcNow) is var (message, at))
                outgoing.Schedule(message, at);
    }

    /// <summary>`reminder` for the first occurrence after its own whose reminder time is still after `now`; null when none is left.</summary>
    public static (EventReminderDue Message, DateTimeOffset At)? Next(EventReminderDue reminder, IEnumerable<Occurrence> occurrences, DateTimeOffset now) =>
        occurrences.FirstOrDefault(o => o.StartsAt > reminder.OccurrenceStartsAt && o.StartsAt.AddMinutes(-reminder.Minutes) > now) is { } next
            ? (reminder with { OccurrenceStartsAt = next.StartsAt }, next.StartsAt.AddMinutes(-reminder.Minutes))
            : null;

    public static string Text(string title, int minutes) => minutes == 0 ? $"{title} starts now" : $"{title} starts in {Label(minutes)}";

    static string Label(int minutes) =>
        minutes % 1440 == 0 ? Plural(minutes / 1440, "day")
        : minutes % 60 == 0 ? Plural(minutes / 60, "hour")
        : Plural(minutes, "minute");

    static string Plural(int n, string unit) => n == 1 ? $"1 {unit}" : $"{n} {unit}s";
}

public record GuestView(Guid Id, string Name, Answer Answer);

// One occurrence: StartsAt and EndsAt are its own, FirstStartsAt and FirstEndsAt the series' first (what editing changes).
public record EventView(Guid Id, Guid OwnerId, string OwnerName, string Title, string Description, string Address,
    DateTimeOffset StartsAt, DateTimeOffset EndsAt, GuestView[] Guests, int[] Reminders, Repeat? Repeat, DateTimeOffset FirstStartsAt, DateTimeOffset FirstEndsAt)
{
    /// <summary>`Reminders` are the viewer's own; `occurrence` defaults to the first.</summary>
    public static EventView Of(CalendarEvent e, IReadOnlyDictionary<Guid, User> people, Guid viewer, Occurrence? occurrence = null)
    {
        string name(Guid id) => people.TryGetValue(id, out var u) ? u.Name ?? u.Email : "Deleted user";
        var (starts, ends) = occurrence ?? new(e.StartsAt, e.EndsAt);
        return new(e.Id, e.OwnerId, name(e.OwnerId), e.Title, e.Description, e.Address, starts, ends,
            [.. e.Guests.Select(g => new GuestView(g.UserId, name(g.UserId), g.Answer))], e.RemindersOf(viewer) ?? [], e.Repeat, e.StartsAt, e.EndsAt);
    }
}
