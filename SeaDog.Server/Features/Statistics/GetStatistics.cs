using System.Linq.Expressions;
using SeaDog.Server.Features.Chats;
using SeaDog.Server.Features.Users;
using Microsoft.AspNetCore.Authorization;

namespace SeaDog.Server.Features.Statistics;

public static class GetStatistics
{
    public static readonly TimeSpan Week = TimeSpan.FromDays(7);

    public record Response(int RegisteredUsers, int MessagesLastWeek);

    [Authorize(Roles = Roles.Admin)]
    [WolverineGet("/api/statistics")]
    public static async Task<Response> Handle(IQuerySession session, TimeProvider time)
    {
        var users = await session.Query<User>().CountAsync();
        var messages = await session.Events.QueryRawEventDataOnly<MessageSent>().CountAsync(SentSince(time.GetUtcNow() - Week));
        return new Response(users, messages);
    }

    public static Expression<Func<MessageSent, bool>> SentSince(DateTimeOffset since) => m => m.SentAt >= since;
}
