using System.Security.Claims;
using SeaDog.Server.Common;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;
using Wolverine;

namespace SeaDog.Server.Features.Calendar;

public static class AnswerEvent
{
    // Accepting again changes the guest's own reminders.
    public record Command(bool Accept, int[]? Reminders);

    [Authorize]
    [WolverinePost("/api/events/{eventId}/answer")]
    public static async Task<(IResult, OutgoingMessages)> Handle(Command cmd, [WriteAggregate("eventId")] IEventStream<CalendarEvent> stream, ClaimsPrincipal principal, IDocumentSession session)
    {
        var me = principal.UserId();
        var e = stream.Aggregate!;
        if (e.GuestOf(me) is not { } guest) return (Results.Problem("You're not invited to this event.", statusCode: 403), []);
        var reminders = cmd.Accept ? EventDetails.NormalizedReminders(cmd.Reminders) : [];
        if (EventDetails.ReminderProblem(reminders) is { } problem) return (Results.Problem(problem, statusCode: 400), []);

        stream.AppendOne(new EventAnswered(me, cmd.Accept, cmd.Accept ? reminders : null));
        var outgoing = new OutgoingMessages();
        if (guest.Answer != (cmd.Accept ? Answer.Accepted : Answer.Declined) && await session.LoadAsync<User>(me) is { } user)
            outgoing.Add(new EventNotice(e.Id, e.StartsAt, [e.OwnerId], CalendarEvent.Answered(user, cmd.Accept, e.Title)));
        outgoing.ScheduleReminders(new EventReminderDue(e.Id, me, e.Revision, guest.ReminderRevision + 1, 0), e.Occurrences(), reminders);
        return (Results.NoContent(), outgoing);
    }
}
